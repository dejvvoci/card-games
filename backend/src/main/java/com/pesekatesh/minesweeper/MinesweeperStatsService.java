package com.pesekatesh.minesweeper;

import com.pesekatesh.user.User;
import org.springframework.stereotype.Service;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Statistikat e Minesweeper për një përdorues (për vete dhe për krahasimin me miqtë) */
@Service
public class MinesweeperStatsService {

    /** Nivelet me kohë më të mira; Custom s'ruhet fare */
    public static final List<String> LEVELS = List.of("beginner", "intermediate", "expert");

    public record LevelStats(long solved, Long bestTimeMs) {}

    private final MinesweeperResultRepository results;

    public MinesweeperStatsService(MinesweeperResultRepository results) {
        this.results = results;
    }

    public Map<String, LevelStats> statsFor(User user) {
        Map<String, LevelStats> stats = new LinkedHashMap<>();
        for (String level : LEVELS) {
            Long best = results.findFirstByUserAndLevelOrderByTimeMsAsc(user, level)
                    .map(MinesweeperResult::getTimeMs)
                    .orElse(null);
            stats.put(level, new LevelStats(results.countByUserAndLevel(user, level), best));
        }
        return stats;
    }
}
