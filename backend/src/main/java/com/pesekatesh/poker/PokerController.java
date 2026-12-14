package com.pesekatesh.poker;

import com.pesekatesh.user.AuthTokenService;
import com.pesekatesh.user.User;
import com.pesekatesh.user.UserRepository;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.Optional;

/** Statistikat e Pokerit (vetëm për përdorues të loguar). Loja vetë luhet në shfletues. */
@RestController
@RequestMapping("/api/poker")
public class PokerController {

    /** Tavolina ka të shumtën 6 lojtarë me 1 000 000 çipa secili */
    private static final long MAX_POT = 6_000_000L;

    public record ResultRequest(String clientId, long potWon) {}

    private final AuthTokenService tokenService;
    private final UserRepository userRepository;
    private final PokerHandResultRepository results;
    private final PokerStatsService statsService;

    public PokerController(AuthTokenService tokenService, UserRepository userRepository,
                           PokerHandResultRepository results, PokerStatsService statsService) {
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
                && request.potWon() >= 0 && request.potWon() <= MAX_POT;
        if (!valid) return ResponseEntity.badRequest().body("Rezultat i pavlefshëm.");

        if (!results.existsByClientId(request.clientId())) {
            results.save(new PokerHandResult(user.get(), request.clientId(), request.potWon()));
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
