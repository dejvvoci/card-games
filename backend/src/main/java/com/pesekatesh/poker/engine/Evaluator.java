package com.pesekatesh.poker.engine;

import com.pesekatesh.poker.engine.PokerTypes.PokerCard;
import com.pesekatesh.poker.engine.PokerTypes.Suit;

import java.util.ArrayList;
import java.util.List;

/**
 * Dora më e mirë me 5 letra nga 5 deri në 7 letra. Port i evaluator.ts: rezultatet (kategoria,
 * pesë letrat dhe pikët) janë të njëjta, çka e provojnë fixtures e përbashkëta.
 */
public final class Evaluator {

    public static final int HIGH_CARD = 0;
    public static final int PAIR = 1;
    public static final int TWO_PAIR = 2;
    public static final int TRIPS = 3;
    public static final int STRAIGHT = 4;
    public static final int FLUSH = 5;
    public static final int FULL_HOUSE = 6;
    public static final int QUADS = 7;
    public static final int STRAIGHT_FLUSH = 8;

    /** score: sa më i lartë, aq më e fortë dora; duar të barabarta kanë të njëjtin numër */
    public record Hand(int category, int score, List<PokerCard> cards) {}

    private Evaluator() {}

    private static Hand toHand(int category, List<PokerCard> cards) {
        // te 5-4-3-2-A asi vlen si 1
        boolean wheel = (category == STRAIGHT || category == STRAIGHT_FLUSH) && cards.get(0).rank() == 5;
        int score = category;
        for (int i = 0; i < cards.size(); i++) {
            score = score * 15 + (wheel && i == 4 ? 1 : cards.get(i).rank());
        }
        return new Hand(category, score, List.copyOf(cards));
    }

    /** Shkalla më e lartë te letra të renditura nga më e madhja, ose null */
    private static List<PokerCard> straightIn(List<PokerCard> sorted) {
        PokerCard[] byRank = new PokerCard[15];
        for (PokerCard card : sorted) {
            if (byRank[card.rank()] == null) byRank[card.rank()] = card;
        }
        if (byRank[14] != null) byRank[1] = byRank[14];

        List<PokerCard> run = new ArrayList<>();
        for (int rank = 14; rank >= 1; rank--) {
            PokerCard card = byRank[rank];
            if (card == null) {
                run = new ArrayList<>();
                continue;
            }
            run.add(card);
            if (run.size() == 5) return run;
        }
        return null;
    }

    private static boolean sameCard(List<PokerCard> list, PokerCard card) {
        for (PokerCard other : list) {
            if (other == card) return true;
        }
        return false;
    }

    private static List<PokerCard> withKickers(List<PokerCard> cards, List<PokerCard> made) {
        List<PokerCard> all = new ArrayList<>(made);
        for (PokerCard card : cards) {
            if (!sameCard(made, card)) all.add(card);
        }
        return all.subList(0, Math.min(5, all.size()));
    }

    public static Hand evaluate(List<PokerCard> input) {
        List<PokerCard> cards = new ArrayList<>(input);
        cards.sort((a, b) -> b.rank() - a.rank());

        List<PokerCard> flush = null;
        for (Suit suit : Suit.values()) {
            List<PokerCard> same = cards.stream().filter(c -> c.suit() == suit).toList();
            if (same.size() >= 5) flush = same;
        }
        if (flush != null) {
            List<PokerCard> straightFlush = straightIn(flush);
            if (straightFlush != null) return toHand(STRAIGHT_FLUSH, straightFlush);
        }

        // grupet e së njëjtës vlerë: më të mëdhatë së pari, pastaj vlera më e lartë
        List<List<PokerCard>> groups = new ArrayList<>();
        for (PokerCard card : cards) {
            List<PokerCard> last = groups.isEmpty() ? null : groups.get(groups.size() - 1);
            if (last != null && last.get(0).rank() == card.rank()) last.add(card);
            else {
                List<PokerCard> group = new ArrayList<>();
                group.add(card);
                groups.add(group);
            }
        }
        groups.sort((a, b) -> a.size() != b.size() ? b.size() - a.size() : b.get(0).rank() - a.get(0).rank());
        List<PokerCard> first = groups.get(0);
        List<PokerCard> second = groups.size() > 1 ? groups.get(1) : null;

        if (first.size() == 4) return toHand(QUADS, withKickers(cards, first));
        if (first.size() == 3 && second != null && second.size() >= 2) {
            return toHand(FULL_HOUSE, List.of(first.get(0), first.get(1), first.get(2), second.get(0), second.get(1)));
        }
        if (flush != null) return toHand(FLUSH, flush.subList(0, 5));
        List<PokerCard> straight = straightIn(cards);
        if (straight != null) return toHand(STRAIGHT, straight);
        if (first.size() == 3) return toHand(TRIPS, withKickers(cards, first));
        if (first.size() == 2 && second != null && second.size() == 2) {
            List<PokerCard> made = new ArrayList<>(first);
            made.addAll(second);
            return toHand(TWO_PAIR, withKickers(cards, made));
        }
        if (first.size() == 2) return toHand(PAIR, withKickers(cards, first));
        return toHand(HIGH_CARD, cards.subList(0, Math.min(5, cards.size())));
    }
}
