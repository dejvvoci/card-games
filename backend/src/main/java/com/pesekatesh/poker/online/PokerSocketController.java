package com.pesekatesh.poker.online;

import org.springframework.context.event.EventListener;
import org.springframework.messaging.handler.annotation.MessageMapping;
import org.springframework.messaging.handler.annotation.Payload;
import org.springframework.stereotype.Controller;
import org.springframework.web.socket.messaging.SessionDisconnectEvent;

import java.nio.charset.StandardCharsets;
import java.security.Principal;

/**
 * Të gjitha komandat e lojtarit hyjnë këtu (/app/poker/command). Kush është lojtari nuk merret
 * kurrë nga mesazhi, por nga Principal-i i lidhjes, i lidhur me ulësjen me sekretin e ulëses.
 */
@Controller
public class PokerSocketController {

    private final PokerTableService service;

    public PokerSocketController(PokerTableService service) {
        this.service = service;
    }

    /** Merret si byte[] që të mos varet nga content-type i klientit */
    @MessageMapping("/poker/command")
    public void command(@Payload byte[] payload, Principal principal) {
        if (principal == null) return;
        service.command(principal.getName(), new String(payload, StandardCharsets.UTF_8));
    }

    @EventListener
    public void disconnected(SessionDisconnectEvent event) {
        Principal user = event.getUser();
        if (user != null && user.getName().startsWith(PokerWebSocketConfig.PRINCIPAL_PREFIX)) {
            service.unbind(user.getName());
        }
    }
}
