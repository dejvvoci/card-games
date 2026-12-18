package com.pesekatesh.poker.engine;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;
import com.fasterxml.jackson.annotation.JsonValue;

import java.util.List;
import java.util.Map;

/**
 * Tipet e motorit të Pokerit. Emrat e fushave JSON janë të njëjtët me motorin TypeScript
 * (card-games-frontend/src/app/games/poker/engine/types.ts), që ndërfaqja t'i ripërdorë pa përkthim.
 */
public final class PokerTypes {

    private PokerTypes() {}

    public enum Suit { MAC, ZEMER, ROMB, SPATHI }

    /** rank: 2..14 (11=J, 12=Q, 13=K, 14=A) */
    public record PokerCard(Suit suit, int rank) {

        private static final String RANKS = "23456789TJQKA";

        /** "As", "Td", "2c": vlera + s/h/d/c, si te testet e frontend-it */
        public static PokerCard of(String text) {
            int rank = RANKS.indexOf(text.charAt(0)) + 2;
            Suit suit = switch (text.charAt(1)) {
                case 's' -> Suit.MAC;
                case 'h' -> Suit.ZEMER;
                case 'd' -> Suit.ROMB;
                case 'c' -> Suit.SPATHI;
                default -> throw new IllegalArgumentException("Suit i panjohur: " + text);
            };
            if (rank < 2) throw new IllegalArgumentException("Vlerë e panjohur: " + text);
            return new PokerCard(suit, rank);
        }

        public static List<PokerCard> list(String text) {
            return text.isBlank() ? List.of() : java.util.Arrays.stream(text.trim().split("\\s+")).map(PokerCard::of).toList();
        }
    }

    public enum Street { PREFLOP, FLOP, TURN, RIVER, SHOWDOWN, HAND_END }

    public enum ActionType {
        FOLD("fold"), CHECK("check"), CALL("call"), BET("bet"), RAISE("raise"), ALL_IN("allIn");

        private final String json;

        ActionType(String json) { this.json = json; }

        @JsonValue
        public String json() { return json; }

        @JsonCreator
        public static ActionType fromJson(String value) {
            for (ActionType type : values()) {
                if (type.json.equals(value)) return type;
            }
            throw new IllegalArgumentException("Veprim i panjohur: " + value);
        }
    }

    /** amount = totali i bastit tim në këtë raund (jo sa shtoj); vetëm për bet dhe raise */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record Action(ActionType type, Integer amount) {
        public static Action of(ActionType type) { return new Action(type, null); }
        public static Action of(ActionType type, int amount) { return new Action(type, amount); }
    }

    public record AmountRange(int min, int max) {}

    /** call/allIn: çipat që shtohen; null kur s'lejohet */
    public record ValidActions(boolean fold, boolean check, Integer call, AmountRange bet,
                               AmountRange raise, Integer allIn) {}

    public record Pot(int amount, List<String> eligible) {}

    public record PotResult(int amount, List<String> eligible, List<String> winners,
                            Map<String, Integer> shares) {}

    /** category: 0 High Card … 8 Straight Flush; cards = 5 letrat që formojnë dorën */
    public record ShownHand(int category, List<PokerCard> cards) {}

    public record HandResult(boolean showdown, List<PotResult> pots, Map<String, ShownHand> hands) {}

    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record LogEntry(String type, String playerId, Integer amount, String blind, String action,
                           Boolean allIn, String street, List<PokerCard> cards, Integer pot) {

        static LogEntry blind(String playerId, int amount, String blind) {
            return new LogEntry("blind", playerId, amount, blind, null, null, null, null, null);
        }

        static LogEntry action(String playerId, ActionType action, int amount, boolean allIn) {
            return new LogEntry("action", playerId, amount, null, action.json(), allIn, null, null, null);
        }

        static LogEntry street(Street street, List<PokerCard> cards) {
            return new LogEntry("street", null, null, null, null, null, street.name(), cards, null);
        }

        static LogEntry returned(String playerId, int amount) {
            return new LogEntry("return", playerId, amount, null, null, null, null, null, null);
        }

        static LogEntry win(String playerId, int amount, int pot) {
            return new LogEntry("win", playerId, amount, null, null, null, null, null, pot);
        }
    }

    public record TableConfig(int smallBlind, int bigBlind, int startingStack) {}

    public record Seat(String id, String name, @JsonProperty("isHuman") boolean isHuman) {}

    public record PublicPlayer(String id, String name, @JsonProperty("isHuman") boolean isHuman,
                               int stack, int bet, int committed, boolean folded, boolean allIn,
                               boolean inHand, List<PokerCard> holeCards) {}

    /** Gjithçka që një lojtar ka të drejtë të dijë: asnjë letër e fshehur, asnjë dek */
    public record PublicState(String viewerId, TableConfig config, List<PublicPlayer> players,
                              int handNumber, int button, int smallBlindSeat, int bigBlindSeat,
                              Street street, List<PokerCard> board, Integer toAct, int currentBet,
                              int minRaise, List<Pot> pots, HandResult result, List<LogEntry> log) {}
}
