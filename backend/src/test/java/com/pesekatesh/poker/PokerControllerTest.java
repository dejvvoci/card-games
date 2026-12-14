package com.pesekatesh.poker;

import com.pesekatesh.user.AuthTokenService;
import com.pesekatesh.user.User;
import com.pesekatesh.user.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class PokerControllerTest {

    private final AuthTokenService tokens = mock(AuthTokenService.class);
    private final UserRepository users = mock(UserRepository.class);
    private final PokerHandResultRepository results = mock(PokerHandResultRepository.class);
    private final PokerController controller =
            new PokerController(tokens, users, results, new PokerStatsService(results));
    private final User ana = mock(User.class);

    @BeforeEach
    void login() {
        when(tokens.resolveUserId("t")).thenReturn(Optional.of(1L));
        when(users.findById(1L)).thenReturn(Optional.of(ana));
    }

    private int post(String clientId, long potWon, String auth) {
        return controller.save(new PokerController.ResultRequest(clientId, potWon), auth).getStatusCode().value();
    }

    @Test
    void savesEachHandOnlyOnce() {
        assertThat(post("s:1", 40, "Bearer t")).isEqualTo(204);
        when(results.existsByClientId("s:1")).thenReturn(true);
        assertThat(post("s:1", 40, "Bearer t")).isEqualTo(204);

        verify(results, times(1)).save(any(PokerHandResult.class));
    }

    @Test
    void refusesStrangersAndImpossibleResults() {
        assertThat(post("s:1", 40, null)).isEqualTo(401);
        assertThat(post("", 40, "Bearer t")).isEqualTo(400);
        assertThat(post("s:1", -1, "Bearer t")).isEqualTo(400);
        assertThat(post("s:1", 6_000_001, "Bearer t")).isEqualTo(400);
        assertThat(post("x".repeat(65), 1, "Bearer t")).isEqualTo(400);

        verify(results, never()).save(any(PokerHandResult.class));
    }

    @Test
    void reportsPlayedWonAndBiggestPot() {
        when(results.countByUser(ana)).thenReturn(12L);
        when(results.countByUserAndPotWonGreaterThan(ana, 0)).thenReturn(5L);
        when(results.findFirstByUserOrderByPotWonDesc(ana))
                .thenReturn(Optional.of(new PokerHandResult(ana, "s:9", 730)));

        assertThat(controller.stats("Bearer t").getBody()).isEqualTo(new PokerStatsService.Stats(12, 5, 730));
    }
}
