package com.pesekatesh.sudoku;

import com.pesekatesh.user.User;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

public interface SudokuResultRepository extends JpaRepository<SudokuResult, Long> {
    boolean existsByClientId(String clientId);
    long countByUserAndDifficulty(User user, String difficulty);
    Optional<SudokuResult> findFirstByUserAndDifficultyAndHintsLessThanEqualOrderByTimeMsAsc(User user, String difficulty,
                                                                                   int maxHints);
}
