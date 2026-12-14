package com.pesekatesh.poker;

import com.pesekatesh.user.User;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

public interface PokerHandResultRepository extends JpaRepository<PokerHandResult, Long> {
    boolean existsByClientId(String clientId);
    long countByUser(User user);
    long countByUserAndPotWonGreaterThan(User user, long potWon);
    Optional<PokerHandResult> findFirstByUserOrderByPotWonDesc(User user);
}
