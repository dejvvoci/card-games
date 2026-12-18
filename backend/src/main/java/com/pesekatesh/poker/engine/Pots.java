package com.pesekatesh.poker.engine;

import com.pesekatesh.poker.engine.PokerTypes.Pot;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeSet;

/** Pot-i kryesor, side pot-et dhe ndarja e tyre (port i pots.ts). */
public final class Pots {

    /** folded: ka bërë fold (ose s'merr pjesë): çipat mbeten në pot, por s'ka të drejtë mbi të */
    public record Contribution(String id, int amount, boolean folded) {}

    private Pots() {}

    /** Çdo nivel all-in hap një pot të ri, vetëm për ata që e kanë arritur atë nivel */
    public static List<Pot> buildPots(List<Contribution> contributions) {
        TreeSet<Integer> levels = new TreeSet<>();
        for (Contribution c : contributions) {
            if (!c.folded() && c.amount() > 0) levels.add(c.amount());
        }

        List<Pot> pots = new ArrayList<>();
        int previous = 0;
        for (int level : levels) {
            int amount = 0;
            for (Contribution c : contributions) amount += Math.max(0, Math.min(c.amount(), level) - previous);
            List<String> eligible = new ArrayList<>();
            for (Contribution c : contributions) {
                if (!c.folded() && c.amount() >= level) eligible.add(c.id());
            }
            pots.add(new Pot(amount, eligible));
            previous = level;
        }
        // çipat e dikujt që bëri fold mbi nivelin më të lartë mbeten te pot-i i fundit
        int rest = 0;
        for (Contribution c : contributions) rest += Math.max(0, c.amount() - previous);
        if (rest > 0 && !pots.isEmpty()) {
            Pot last = pots.remove(pots.size() - 1);
            pots.add(new Pot(last.amount() + rest, last.eligible()));
        }
        return pots;
    }

    /** Ndan pot-in; çipat tek u shkojnë fituesve të parë në radhën e dhënë (majtas butonit) */
    public static Map<String, Integer> splitPot(int amount, List<String> winners) {
        int base = amount / winners.size();
        int odd = amount - base * winners.size();
        Map<String, Integer> shares = new LinkedHashMap<>();
        for (int i = 0; i < winners.size(); i++) shares.put(winners.get(i), base + (i < odd ? 1 : 0));
        return shares;
    }
}
