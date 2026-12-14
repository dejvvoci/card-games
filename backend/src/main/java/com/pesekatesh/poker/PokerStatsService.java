package com.pesekatesh.poker;

import com.pesekatesh.user.User;
import org.springframework.stereotype.Service;

/** Statistikat e Pokerit për një përdorues (për vete dhe për krahasimin me miqtë) */
@Service
public class PokerStatsService {

    public record Stats(long handsPlayed, long handsWon, long biggestPot) {}

    private final PokerHandResultRepository results;

    public PokerStatsService(PokerHandResultRepository results) {
        this.results = results;
    }

    public Stats statsFor(User user) {
        long biggest = results.findFirstByUserOrderByPotWonDesc(user)
                .map(PokerHandResult::getPotWon)
                .orElse(0L);
        return new Stats(results.countByUser(user), results.countByUserAndPotWonGreaterThan(user, 0), biggest);
    }
}
