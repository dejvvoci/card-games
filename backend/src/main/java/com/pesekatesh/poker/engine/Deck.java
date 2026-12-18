package com.pesekatesh.poker.engine;

import com.pesekatesh.poker.engine.PokerTypes.PokerCard;
import com.pesekatesh.poker.engine.PokerTypes.Suit;

import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.List;
import java.util.function.IntUnaryOperator;

/** Deku me 52 letra dhe përzierja Fisher–Yates; RNG kriptografik vetëm në server. */
public final class Deck {

    private static final SecureRandom SECURE = new SecureRandom();

    private Deck() {}

    public static List<PokerCard> fullDeck() {
        List<PokerCard> deck = new ArrayList<>(52);
        for (Suit suit : Suit.values()) {
            for (int rank = 2; rank <= 14; rank++) deck.add(new PokerCard(suit, rank));
        }
        return deck;
    }

    /** `random` kthen një numër të plotë në [0, max); SecureRandom.nextInt është uniform (pa anim) */
    public static List<PokerCard> shuffled(IntUnaryOperator random) {
        List<PokerCard> deck = fullDeck();
        for (int i = deck.size() - 1; i > 0; i--) {
            int j = random.applyAsInt(i + 1);
            PokerCard swap = deck.get(i);
            deck.set(i, deck.get(j));
            deck.set(j, swap);
        }
        return deck;
    }

    public static List<PokerCard> shuffled() {
        return shuffled(SECURE::nextInt);
    }

    /** Numër i rastësishëm kriptografik në [0, max) */
    public static int secureInt(int max) {
        return SECURE.nextInt(max);
    }

    /** Fillon me letrat e dhëna (në radhën e ndarjes) dhe plotëson me të tjerat sipas fullDeck() */
    public static List<PokerCard> completed(List<PokerCard> prefix) {
        List<PokerCard> deck = new ArrayList<>(prefix);
        for (PokerCard card : fullDeck()) {
            if (!prefix.contains(card)) deck.add(card);
        }
        return deck;
    }
}
