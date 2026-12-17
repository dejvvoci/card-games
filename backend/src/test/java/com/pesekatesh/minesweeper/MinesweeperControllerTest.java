package com.pesekatesh.minesweeper;

import com.pesekatesh.user.AuthTokenService;
import com.pesekatesh.user.User;
import com.pesekatesh.user.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.Map;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class MinesweeperControllerTest {

    private final AuthTokenService tokens = mock(AuthTokenService.class);
    private final UserRepository users = mock(UserRepository.class);
    private final MinesweeperResultRepository results = mock(MinesweeperResultRepository.class);
    private final MinesweeperController controller =
            new MinesweeperController(tokens, users, results, new MinesweeperStatsService(results));
    private final User ana = mock(User.class);

    @BeforeEach
    void login() {
        when(tokens.resolveUserId("t")).thenReturn(Optional.of(1L));
        when(users.findById(1L)).thenReturn(Optional.of(ana));
    }

    private int post(String clientId, String level, long timeMs, String auth) {
        return controller.save(new MinesweeperController.ResultRequest(clientId, level, timeMs), auth)
                .getStatusCode().value();
    }

    @Test
    void savesEachWinOnlyOnce() {
        assertThat(post("g:1", "beginner", 41_000, "Bearer t")).isEqualTo(204);
        when(results.existsByClientId("g:1")).thenReturn(true);
        assertThat(post("g:1", "beginner", 41_000, "Bearer t")).isEqualTo(204);

        verify(results, times(1)).save(any(MinesweeperResult.class));
    }

    @Test
    void acceptsEveryRankedLevelButNotCustom() {
        assertThat(post("g:1", "beginner", 1, "Bearer t")).isEqualTo(204);
        assertThat(post("g:2", "intermediate", 1, "Bearer t")).isEqualTo(204);
        assertThat(post("g:3", "expert", 604_800_000L, "Bearer t")).isEqualTo(204);
        assertThat(post("g:4", "custom", 1000, "Bearer t")).isEqualTo(400);
        assertThat(post("g:5", "Beginner", 1000, "Bearer t")).isEqualTo(400);

        verify(results, times(3)).save(any(MinesweeperResult.class));
    }

    @Test
    void refusesStrangersAndImpossibleResults() {
        assertThat(post("g:1", "beginner", 1000, null)).isEqualTo(401);
        assertThat(post("g:1", "beginner", 1000, "Bearer gabim")).isEqualTo(401);
        assertThat(post("g:1", "beginner", 1000, "Basic t")).isEqualTo(401);
        assertThat(post("", "beginner", 1000, "Bearer t")).isEqualTo(400);
        assertThat(post(null, "beginner", 1000, "Bearer t")).isEqualTo(400);
        assertThat(post("x".repeat(65), "beginner", 1000, "Bearer t")).isEqualTo(400);
        assertThat(post("g:1", null, 1000, "Bearer t")).isEqualTo(400);
        assertThat(post("g:1", "beginner", 0, "Bearer t")).isEqualTo(400);
        assertThat(post("g:1", "beginner", -5, "Bearer t")).isEqualTo(400);
        assertThat(post("g:1", "beginner", 604_800_001L, "Bearer t")).isEqualTo(400);

        verify(results, never()).save(any(MinesweeperResult.class));
    }

    @Test
    void reportsSolvedCountAndBestTimePerLevel() {
        when(results.countByUserAndLevel(ana, "beginner")).thenReturn(7L);
        when(results.findFirstByUserAndLevelOrderByTimeMsAsc(ana, "beginner"))
                .thenReturn(Optional.of(new MinesweeperResult(ana, "g:9", "beginner", 23_500)));

        Object body = controller.stats("Bearer t").getBody();

        assertThat(body).isEqualTo(Map.of(
                "beginner", new MinesweeperStatsService.LevelStats(7, 23_500L),
                "intermediate", new MinesweeperStatsService.LevelStats(0, null),
                "expert", new MinesweeperStatsService.LevelStats(0, null)));
        // renditja e niveleve mbahet si te Sudoku (LinkedHashMap)
        assertThat(new ArrayList<Object>(((Map<?, ?>) body).keySet()))
                .containsExactly("beginner", "intermediate", "expert");
    }

    @Test
    void keepsStatsPrivateToLoggedInUsers() {
        assertThat(controller.stats(null).getStatusCode().value()).isEqualTo(401);
        assertThat(controller.stats("Bearer gabim").getStatusCode().value()).isEqualTo(401);
    }
}
