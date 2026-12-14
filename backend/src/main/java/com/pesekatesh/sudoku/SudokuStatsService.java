package com.pesekatesh.sudoku;

import com.pesekatesh.user.User;
import org.springframework.stereotype.Service;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Statistikat e Sudoku-s për një përdorues (për vete dhe për krahasimin me miqtë) */
@Service
public class SudokuStatsService {

    public static final List<String> DIFFICULTIES = List.of("easy", "medium", "hard");
    /** Sa hint-e lejon loja; rezultatet e vjetra me më shumë s'numërohen si "koha më e mirë" */
    private static final int MAX_HINTS = 3;

    public record LevelStats(long solved, Long bestTimeMs) {}

    private final SudokuResultRepository results;

    public SudokuStatsService(SudokuResultRepository results) {
        this.results = results;
    }

    public Map<String, LevelStats> statsFor(User user) {
        Map<String, LevelStats> stats = new LinkedHashMap<>();
        for (String difficulty : DIFFICULTIES) {
            Long best = results.findFirstByUserAndDifficultyAndHintsLessThanEqualOrderByTimeMsAsc(user, difficulty, MAX_HINTS)
                    .map(SudokuResult::getTimeMs)
                    .orElse(null);
            stats.put(difficulty, new LevelStats(results.countByUserAndDifficulty(user, difficulty), best));
        }
        return stats;
    }
}
