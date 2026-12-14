package com.pesekatesh.sudoku;

import com.pesekatesh.user.AuthTokenService;
import com.pesekatesh.user.User;
import com.pesekatesh.user.UserRepository;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.Optional;

/** Rezultatet dhe kohët më të mira te Sudoku (vetëm për përdorues të loguar) */
@RestController
@RequestMapping("/api/sudoku")
public class SudokuController {

    private static final long MAX_TIME_MS = 7L * 24 * 60 * 60 * 1000;

    public record ResultRequest(String clientId, String difficulty, long timeMs, int hints) {}

    private final AuthTokenService tokenService;
    private final UserRepository userRepository;
    private final SudokuResultRepository results;
    private final SudokuStatsService statsService;

    public SudokuController(AuthTokenService tokenService, UserRepository userRepository,
                            SudokuResultRepository results, SudokuStatsService statsService) {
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
                && request.difficulty() != null && SudokuStatsService.DIFFICULTIES.contains(request.difficulty())
                && request.timeMs() > 0 && request.timeMs() <= MAX_TIME_MS
                && request.hints() >= 0 && request.hints() <= 81;
        if (!valid) return ResponseEntity.badRequest().body("Rezultat i pavlefshëm.");

        if (!results.existsByClientId(request.clientId())) {
            results.save(new SudokuResult(user.get(), request.clientId(), request.difficulty(),
                    request.timeMs(), request.hints()));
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
