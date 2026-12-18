package com.pesekatesh.poker.online;

/**
 * Dërgon një mesazh JSON te një lidhje e vetme (Principal-i i saj). Nuk ka kanal të përbashkët:
 * asgjë private nuk kalon ndonjëherë nga /topic.
 */
public interface PokerPublisher {
    void send(String principal, String json);
}
