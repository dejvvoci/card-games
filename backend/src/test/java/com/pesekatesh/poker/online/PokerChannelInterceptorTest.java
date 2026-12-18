package com.pesekatesh.poker.online;

import com.pesekatesh.poker.online.Harness.Player;
import com.pesekatesh.poker.online.PokerWebSocketConfig.PokerChannelInterceptor;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.messaging.Message;
import org.springframework.messaging.MessageChannel;
import org.springframework.messaging.simp.stomp.StompCommand;
import org.springframework.messaging.simp.stomp.StompHeaderAccessor;
import org.springframework.messaging.support.MessageBuilder;

import java.security.Principal;
import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** Kapaku i kanalit: kush mund të lidhet, ku të abonohet dhe ku të dërgojë. */
class PokerChannelInterceptorTest {

    private final Harness h = new Harness(1);
    private final Player host = h.host(TableSettings.defaults());
    /** Çdo ERROR që interceptor-i i dërgon klientit (kanali dalës i rremë) */
    private final List<Message<?>> sentToClient = new ArrayList<>();

    @SuppressWarnings("unchecked")
    private PokerChannelInterceptor interceptor() {
        ObjectProvider<PokerTableService> provider = mock(ObjectProvider.class);
        when(provider.getObject()).thenReturn(h.service);
        ObjectProvider<MessageChannel> outbound = mock(ObjectProvider.class);
        when(outbound.getObject()).thenReturn((message, timeout) -> sentToClient.add(message));
        return new PokerChannelInterceptor(provider, outbound);
    }

    private static Message<byte[]> frame(StompCommand command, String user, String destination, String secret) {
        StompHeaderAccessor accessor = StompHeaderAccessor.create(command);
        accessor.setSessionId("s1");
        accessor.setUser((Principal) () -> user);
        if (destination != null) accessor.setDestination(destination);
        if (secret != null) accessor.addNativeHeader("seat-secret", secret);
        return MessageBuilder.createMessage(new byte[0], accessor.getMessageHeaders());
    }

    private void passes(Message<?> message) {
        assertThat(interceptor().preSend(message, null)).isSameAs(message);
    }

    /** Korniza hidhet (s'arrin kurrë te brokeri), pa përjashtim, dhe klienti merr ERROR për sesionin e vet */
    private void blocked(Message<?> message) {
        int before = sentToClient.size();
        assertThat(interceptor().preSend(message, null)).isNull();
        assertThat(sentToClient).hasSize(before + 1);
        StompHeaderAccessor error = StompHeaderAccessor.wrap(sentToClient.get(before));
        assertThat(error.getCommand()).isEqualTo(StompCommand.ERROR);
        assertThat(error.getSessionId()).isEqualTo("s1");
        assertThat(error.getMessage()).isEqualTo("Access denied");
    }

    @Test
    void aPokerConnectionNeedsTheRealSeatSecret() {
        blocked(frame(StompCommand.CONNECT, "poker-1", null, null));
        blocked(frame(StompCommand.CONNECT, "poker-1", null, ""));
        blocked(frame(StompCommand.CONNECT, "poker-1", null, "guess"));
        blocked(frame(StompCommand.CONNECT, "poker-1", null, host.id));        // id-ja publike s'është sekret
        passes(frame(StompCommand.CONNECT, "poker-1", null, host.secret));
        // dhe tani ky Principal është i lidhur me ulësjen
        h.service.command("poker-1", "{\"type\":\"sync\"}");
        assertThat(h.sent.stream().anyMatch(s -> s.principal().equals("poker-1") && s.json().contains("\"snapshot\""))).isTrue();
    }

    @Test
    void aPokerConnectionThatNeverPresentedASecretCanNeitherSubscribeNorSend() {
        blocked(frame(StompCommand.SUBSCRIBE, "poker-1", "/user/queue/poker", null));
        blocked(frame(StompCommand.SEND, "poker-1", "/app/poker/command", null));
        passes(frame(StompCommand.CONNECT, "poker-1", null, host.secret));
        passes(frame(StompCommand.SUBSCRIBE, "poker-1", "/user/queue/poker", null));
        passes(frame(StompCommand.SEND, "poker-1", "/app/poker/command", null));
        h.service.unbind("poker-1");
        blocked(frame(StompCommand.SEND, "poker-1", "/app/poker/command", null));
    }

    @Test
    void aPokerConnectionCanOnlyReadItsOwnQueueAndSendTheCommand() {
        h.service.bind(host.secret, "poker-1");
        passes(frame(StompCommand.SUBSCRIBE, "poker-1", "/user/queue/poker", null));
        blocked(frame(StompCommand.SUBSCRIBE, "poker-1", "/topic/room/1", null));
        blocked(frame(StompCommand.SUBSCRIBE, "poker-1", "/user/queue/derr-state", null));
        blocked(frame(StompCommand.SUBSCRIBE, "poker-1", "/queue/poker", null));
        blocked(frame(StompCommand.SUBSCRIBE, "poker-1", null, null));

        passes(frame(StompCommand.SEND, "poker-1", "/app/poker/command", null));
        blocked(frame(StompCommand.SEND, "poker-1", "/app/room/join", null));
        blocked(frame(StompCommand.SEND, "poker-1", "/topic/room/1", null));
        blocked(frame(StompCommand.SEND, "poker-1", "/app/poker/other", null));
    }

    @Test
    void theOtherGamesConnectionsCannotTouchPoker() {
        // lidhja e vjetër (/ws-pesekatesh) merr Principal nga ?playerId= të klientit: s'duhet të arrijë te Pokeri
        blocked(frame(StompCommand.SEND, "someone", "/app/poker/command", null));
        blocked(frame(StompCommand.SUBSCRIBE, "someone", "/user/queue/poker", null));
        passes(frame(StompCommand.SUBSCRIBE, "someone", "/topic/room/1", null));
        passes(frame(StompCommand.SEND, "someone", "/app/room/join", null));
        passes(frame(StompCommand.CONNECT, "someone", null, null));
    }
}
