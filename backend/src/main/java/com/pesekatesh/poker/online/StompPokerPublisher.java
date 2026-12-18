package com.pesekatesh.poker.online;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Component;

/** Dërgon JSON-in si tekst te /user/queue/poker të një lidhjeje të vetme. */
@Component
public class StompPokerPublisher implements PokerPublisher {

    private static final Logger LOG = LoggerFactory.getLogger(StompPokerPublisher.class);

    private final SimpMessagingTemplate template;

    public StompPokerPublisher(SimpMessagingTemplate template) {
        this.template = template;
    }

    @Override
    public void send(String principal, String json) {
        try {
            template.convertAndSendToUser(principal, "/queue/poker", json);
        } catch (RuntimeException e) {
            // një lidhje e mbyllur s'duhet ta prishë transmetimin te të tjerët
            LOG.debug("Dërgimi te {} dështoi", principal, e);
        }
    }
}
