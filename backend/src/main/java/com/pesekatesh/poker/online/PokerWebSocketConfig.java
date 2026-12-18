package com.pesekatesh.poker.online;

import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.server.ServerHttpRequest;
import org.springframework.messaging.Message;
import org.springframework.messaging.MessageChannel;
import org.springframework.messaging.simp.stomp.StompCommand;
import org.springframework.messaging.simp.stomp.StompHeaderAccessor;
import org.springframework.messaging.support.ChannelInterceptor;
import org.springframework.messaging.support.MessageBuilder;
import org.springframework.messaging.support.MessageHeaderAccessor;
import org.springframework.web.socket.WebSocketHandler;
import org.springframework.web.socket.config.annotation.StompEndpointRegistry;
import org.springframework.web.socket.config.annotation.WebSocketMessageBrokerConfigurer;
import org.springframework.web.socket.server.support.DefaultHandshakeHandler;
import org.springframework.messaging.simp.config.ChannelRegistration;

import java.security.Principal;
import java.util.Map;
import java.util.UUID;

/**
 * Lidhja e veçantë e Pokerit online (/ws-poker). Ndryshe nga /ws-pesekatesh, këtu identiteti i
 * seancës e përcakton SERVERI (UUID i rastësishëm që klienti s'e di kurrë), jo një parametër i
 * dërguar nga klienti. Pa sekretin e ulëses lidhja nuk hapet, dhe seanca mund të bëjë vetëm dy gjëra:
 * të abonohet te /user/queue/poker (gjendja e vet) dhe të dërgojë te /app/poker/command.
 */
@Configuration
public class PokerWebSocketConfig implements WebSocketMessageBrokerConfigurer {

    public static final String ENDPOINT = "/ws-poker";
    public static final String PRINCIPAL_PREFIX = "poker-";
    static final String SECRET_HEADER = "seat-secret";
    static final String QUEUE = "/user/queue/poker";
    static final String COMMAND_DESTINATION = "/app/poker/command";

    @Value("${app.allowed-origins:*}")
    private String allowedOrigins;

    /** Me ObjectProvider: shërbimi varet nga brokeri, që varet nga ky konfigurues (rreth i mbyllur) */
    private final ObjectProvider<PokerTableService> service;
    private final ObjectProvider<MessageChannel> clientOutbound;

    public PokerWebSocketConfig(ObjectProvider<PokerTableService> service,
                                @Qualifier("clientOutboundChannel") ObjectProvider<MessageChannel> clientOutbound) {
        this.service = service;
        this.clientOutbound = clientOutbound;
    }

    @Override
    public void registerStompEndpoints(StompEndpointRegistry registry) {
        registry.addEndpoint(ENDPOINT)
                .setAllowedOriginPatterns(allowedOrigins.split(","))
                .setHandshakeHandler(new ServerAssignedPrincipalHandler());
    }

    @Override
    public void configureClientInboundChannel(ChannelRegistration registration) {
        registration.interceptors(new PokerChannelInterceptor(service, clientOutbound));
    }

    static class ServerAssignedPrincipalHandler extends DefaultHandshakeHandler {
        @Override
        protected Principal determineUser(ServerHttpRequest request, WebSocketHandler wsHandler,
                                          Map<String, Object> attributes) {
            String name = PRINCIPAL_PREFIX + UUID.randomUUID();
            return () -> name;
        }
    }

    /** Kontrolli i çdo kornize STOMP: kush lidhet, ku abonohet dhe ku dërgon */
    static class PokerChannelInterceptor implements ChannelInterceptor {

        private final ObjectProvider<PokerTableService> service;
        private final ObjectProvider<MessageChannel> clientOutbound;

        PokerChannelInterceptor(ObjectProvider<PokerTableService> service, ObjectProvider<MessageChannel> clientOutbound) {
            this.service = service;
            this.clientOutbound = clientOutbound;
        }

        @Override
        public Message<?> preSend(Message<?> message, MessageChannel channel) {
            StompHeaderAccessor accessor = MessageHeaderAccessor.getAccessor(message, StompHeaderAccessor.class);
            if (accessor == null || accessor.getCommand() == null) return message;

            Principal user = accessor.getUser();
            boolean poker = user != null && user.getName().startsWith(PRINCIPAL_PREFIX);
            StompCommand command = accessor.getCommand();
            String destination = accessor.getDestination();

            switch (command) {
                case CONNECT, STOMP -> {
                    if (poker) {
                        String secret = accessor.getFirstNativeHeader(SECRET_HEADER);
                        try {
                            if (secret == null || secret.isBlank()) throw PokerRequestException.notFound("No seat.");
                            service.getObject().bind(secret, user.getName());
                        } catch (PokerRequestException e) {
                            return reject(accessor);
                        }
                    }
                }
                case SUBSCRIBE -> {
                    boolean allowed = poker ? bound(user) && QUEUE.equals(destination) : !isPokerDestination(destination);
                    if (!allowed) return reject(accessor);
                }
                case SEND -> {
                    boolean allowed = poker ? bound(user) && COMMAND_DESTINATION.equals(destination) : !isPokerDestination(destination);
                    if (!allowed) return reject(accessor);
                }
                default -> { }
            }
            return message;
        }

        /**
         * Kornizë e palejuar: nuk hedhim përjashtim (me preserveReceiveOrder Spring e gëlltit dhe e shkruan
         * në log bashkë me sekretin). Në vend të kësaj klienti merr një STOMP ERROR dhe lidhja mbyllet.
         */
        private Message<?> reject(StompHeaderAccessor accessor) {
            String sessionId = accessor.getSessionId();
            if (sessionId != null) {
                StompHeaderAccessor error = StompHeaderAccessor.create(StompCommand.ERROR);
                error.setSessionId(sessionId);
                error.setMessage("Access denied");
                error.setLeaveMutable(true);
                clientOutbound.getObject().send(MessageBuilder.createMessage(new byte[0], error.getMessageHeaders()));
            }
            return null;
        }

        /** Pa CONNECT të suksesshëm me sekret, lidhja s'ka të drejtë as të abonohet as të dërgojë */
        private boolean bound(Principal user) {
            return service.getObject().isBound(user.getName());
        }

        private static boolean isPokerDestination(String destination) {
            return destination != null && (destination.startsWith("/app/poker") || destination.startsWith("/user/queue/poker"));
        }
    }
}
