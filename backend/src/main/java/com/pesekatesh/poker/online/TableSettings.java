package com.pesekatesh.poker.online;

import com.fasterxml.jackson.databind.JsonNode;

/**
 * Cilësimet e një tavoline private; vendosen nga host-i në krijim dhe vlerësohen këtu, jo te klienti.
 * Çipat janë vetëm virtualë.
 */
public record TableSettings(int startingStack, int smallBlind, int bigBlind, int maxPlayers,
                            int turnSeconds, int timeBankSeconds, int blindsUpEveryHands) {

    public static final int MIN_STACK = 100;
    public static final int MAX_STACK = 1_000_000;
    public static final int MIN_TURN_SECONDS = 10;
    public static final int MAX_TURN_SECONDS = 120;
    public static final int MAX_TIME_BANK_SECONDS = 300;

    public static TableSettings defaults() {
        return new TableSettings(1000, 5, 10, 6, 30, 60, 0);
    }

    /** Fushat që mungojnë marrin vlerën e paracaktuar; ato që ka duhet të jenë numra të plotë në kufij */
    public static TableSettings parse(JsonNode body) {
        TableSettings d = defaults();
        TableSettings settings = new TableSettings(
                or(Json.integer(body, "startingStack"), d.startingStack),
                or(Json.integer(body, "smallBlind"), d.smallBlind),
                or(Json.integer(body, "bigBlind"), d.bigBlind),
                or(Json.integer(body, "maxPlayers"), d.maxPlayers),
                or(Json.integer(body, "turnSeconds"), d.turnSeconds),
                or(Json.integer(body, "timeBankSeconds"), d.timeBankSeconds),
                or(Json.integer(body, "blindsUpEveryHands"), d.blindsUpEveryHands));
        settings.validate();
        return settings;
    }

    private static int or(Integer value, int fallback) {
        return value != null ? value : fallback;
    }

    public void validate() {
        if (startingStack < MIN_STACK || startingStack > MAX_STACK) {
            throw PokerRequestException.badRequest("Starting stack must be between " + MIN_STACK + " and " + MAX_STACK + ".");
        }
        if (smallBlind < 1 || bigBlind < smallBlind) {
            throw PokerRequestException.badRequest("Blinds must be positive and the small blind cannot exceed the big blind.");
        }
        if ((long) bigBlind * 10 > startingStack) {
            throw PokerRequestException.badRequest("The starting stack must be at least 10 big blinds.");
        }
        if (maxPlayers < 2 || maxPlayers > 6) {
            throw PokerRequestException.badRequest("A table has 2 to 6 players.");
        }
        if (turnSeconds < MIN_TURN_SECONDS || turnSeconds > MAX_TURN_SECONDS) {
            throw PokerRequestException.badRequest("Turn timer must be between " + MIN_TURN_SECONDS + " and " + MAX_TURN_SECONDS + " seconds.");
        }
        if (timeBankSeconds < 0 || timeBankSeconds > MAX_TIME_BANK_SECONDS) {
            throw PokerRequestException.badRequest("Time bank must be between 0 and " + MAX_TIME_BANK_SECONDS + " seconds.");
        }
        if (blindsUpEveryHands != 0 && (blindsUpEveryHands < 3 || blindsUpEveryHands > 50)) {
            throw PokerRequestException.badRequest("Blinds go up every 3 to 50 hands, or never (0).");
        }
    }
}
