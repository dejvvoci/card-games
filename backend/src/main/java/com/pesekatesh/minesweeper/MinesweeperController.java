package com.pesekatesh.minesweeper;

import com.pesekatesh.user.AuthTokenService;
import com.pesekatesh.user.User;
import com.pesekatesh.user.UserRepository;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.Optional;

/** Rezultatet dhe kohët më të mira te Minesweeper (vetëm për përdorues të loguar) */
@RestController
@RequestMapping("/api/minesweeper")
public class MinesweeperController {

    private static final long MAX_TIME_MS = 7L * 24 * 60 * 60 * 1000;

    public record ResultRequest(String clientId, String level, long timeMs) {}

    private final AuthTokenService tokenService;
    private final UserRepository userRepository;
    private final MinesweeperResultRepository results;
    private final MinesweeperStatsService statsService;

    public MinesweeperController(AuthTokenService tokenService, UserRepository userRepository,
                                 MinesweeperResultRepository results, MinesweeperStatsService statsService) {
        this.tokenService = tokenService;
        this.userRepository = userRepository;
        this.results = results;
        this.statsService = statsService;
    }

    @PostMapping("/results")
    public ResponseEntity<?> save(@RequestBody ResultRequest request,
                                  @RequestHeader(value = "Authorization", required = false) String authHeader) {
        Optional<User> user = currentUser(authHeader);
        if (user.isEmpty()) return unauthorized();

        boolean valid = request.clientId() != null && !request.clientId().isBlank() && request.clientId().length() <= 64
                && request.level() != null && MinesweeperStatsService.LEVELS.contains(request.level())
                && request.timeMs() > 0 && request.timeMs() <= MAX_TIME_MS;
        if (!valid) return ResponseEntity.badRequest().body("Rezultat i pavlefshëm.");

        if (!results.existsByClientId(request.clientId())) {
            results.save(new MinesweeperResult(user.get(), request.clientId(), request.level(), request.timeMs()));
        }
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/stats")
    public ResponseEntity<?> stats(@RequestHeader(value = "Authorization", required = false) String authHeader) {
        Optional<User> user = currentUser(authHeader);
        if (user.isEmpty()) return unauthorized();

        return ResponseEntity.ok(statsService.statsFor(user.get()));
    }

    private Optional<User> currentUser(String authHeader) {
        if (authHeader == null || !authHeader.startsWith("Bearer ")) return Optional.empty();
        return tokenService.resolveUserId(authHeader.substring("Bearer ".length()).trim())
                .flatMap(userRepository::findById);
    }

    private ResponseEntity<String> unauthorized() {
        return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body("Duhet të jesh i loguar.");
    }
}
