package com.pesekatesh.minesweeper;

import com.pesekatesh.user.User;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

public interface MinesweeperResultRepository extends JpaRepository<MinesweeperResult, Long> {
    boolean existsByClientId(String clientId);
    long countByUserAndLevel(User user, String level);
    Optional<MinesweeperResult> findFirstByUserAndLevelOrderByTimeMsAsc(User user, String level);
}
