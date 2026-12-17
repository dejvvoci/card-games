package com.pesekatesh.friend;

import com.pesekatesh.minesweeper.MinesweeperStatsService;
import com.pesekatesh.poker.PokerStatsService;
import com.pesekatesh.stats.GameResultService;
import com.pesekatesh.stats.GameType;
import com.pesekatesh.stats.StatsResponse;
import com.pesekatesh.sudoku.SudokuStatsService;
import com.pesekatesh.user.AuthTokenService;
import com.pesekatesh.user.User;
import com.pesekatesh.user.UserRepository;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.*;
import java.util.function.Function;

/** Miqtë: kërkesat, pranimi dhe krahasimi i statistikave (vetëm për përdorues të loguar) */
@RestController
@RequestMapping("/api/friends")
public class FriendController {

    public record FriendRequest(String username) {}

    /** id = id-ja e miqësisë (jo e përdoruesit) */
    public record FriendRef(Long id, String username) {}

    public record Overview(List<FriendRef> friends, List<FriendRef> incoming, List<FriendRef> outgoing) {}

    public record RequestResult(boolean accepted) {}

    public record PlayerStats(Map<GameType, StatsResponse> games,
                              Map<String, SudokuStatsService.LevelStats> sudoku,
                              PokerStatsService.Stats poker,
                              Map<String, MinesweeperStatsService.LevelStats> minesweeper) {}

    public record Comparison(String username, PlayerStats me, PlayerStats friend) {}

    private final AuthTokenService tokenService;
    private final UserRepository userRepository;
    private final FriendshipRepository friendships;
    private final GameResultService gameResults;
    private final SudokuStatsService sudokuStats;
    private final PokerStatsService pokerStats;
    private final MinesweeperStatsService minesweeperStats;

    public FriendController(AuthTokenService tokenService, UserRepository userRepository,
                            FriendshipRepository friendships, GameResultService gameResults,
                            SudokuStatsService sudokuStats, PokerStatsService pokerStats,
                            MinesweeperStatsService minesweeperStats) {
        this.tokenService = tokenService;
        this.userRepository = userRepository;
        this.friendships = friendships;
        this.gameResults = gameResults;
        this.sudokuStats = sudokuStats;
        this.pokerStats = pokerStats;
        this.minesweeperStats = minesweeperStats;
    }

    @GetMapping
    public ResponseEntity<?> overview(@RequestHeader(value = "Authorization", required = false) String authHeader) {
        return withUser(authHeader, me -> {
            List<FriendRef> friends = new ArrayList<>();
            List<FriendRef> incoming = new ArrayList<>();
            List<FriendRef> outgoing = new ArrayList<>();
            for (Friendship f : friendships.findByRequesterOrAddressee(me, me)) {
                FriendRef ref = new FriendRef(f.getId(), f.other(me).getUsername());
                if (f.isAccepted()) friends.add(ref);
                else if (f.getAddressee().getId().equals(me.getId())) incoming.add(ref);
                else outgoing.add(ref);
            }
            friends.sort(Comparator.comparing(FriendRef::username, String.CASE_INSENSITIVE_ORDER));
            return ResponseEntity.ok(new Overview(friends, incoming, outgoing));
        });
    }

    @PostMapping("/requests")
    public ResponseEntity<?> sendRequest(@RequestBody FriendRequest request,
                                         @RequestHeader(value = "Authorization", required = false) String authHeader) {
        return withUser(authHeader, me -> {
            String username = request.username() == null ? "" : request.username().trim();
            Optional<User> target = userRepository.findByUsername(username);
            if (target.isEmpty()) {
                return error(HttpStatus.NOT_FOUND, "Ky përdorues nuk u gjet. Shkruaje emrin saktësisht.");
            }
            if (target.get().getId().equals(me.getId())) {
                return error(HttpStatus.BAD_REQUEST, "S'mund të shtosh veten.");
            }

            Optional<Friendship> existing = friendships.findByPairKey(Friendship.pairKey(me, target.get()));
            if (existing.isPresent()) {
                Friendship f = existing.get();
                if (f.isAccepted()) return error(HttpStatus.CONFLICT, "Jeni tashmë miq.");
                if (f.getRequester().getId().equals(me.getId())) {
                    return error(HttpStatus.CONFLICT, "Kërkesa është dërguar tashmë.");
                }
                // Tjetri ma kishte dërguar i pari -> kërkesa ime vlen si pranim
                f.accept();
                friendships.save(f);
                return ResponseEntity.ok(new RequestResult(true));
            }

            try {
                friendships.save(new Friendship(me, target.get()));
            } catch (DataIntegrityViolationException ex) {
                return error(HttpStatus.CONFLICT, "Kërkesa ekziston tashmë.");
            }
            return ResponseEntity.ok(new RequestResult(false));
        });
    }

    @PostMapping("/requests/{id}/accept")
    public ResponseEntity<?> accept(@PathVariable Long id,
                                    @RequestHeader(value = "Authorization", required = false) String authHeader) {
        return withUser(authHeader, me -> {
            Optional<Friendship> pending = friendships.findById(id)
                    .filter(f -> !f.isAccepted() && f.getAddressee().getId().equals(me.getId()));
            if (pending.isEmpty()) return notFound();
            pending.get().accept();
            friendships.save(pending.get());
            return ResponseEntity.noContent().build();
        });
    }

    /** Refuzon një kërkesë, anulon timen ose heq një mik */
    @DeleteMapping("/{id}")
    public ResponseEntity<?> remove(@PathVariable Long id,
                                    @RequestHeader(value = "Authorization", required = false) String authHeader) {
        return withUser(authHeader, me -> {
            Optional<Friendship> own = friendships.findById(id).filter(f -> f.involves(me));
            if (own.isEmpty()) return notFound();
            friendships.delete(own.get());
            return ResponseEntity.noContent().build();
        });
    }

    @GetMapping("/{id}/compare")
    public ResponseEntity<?> compare(@PathVariable Long id,
                                     @RequestHeader(value = "Authorization", required = false) String authHeader) {
        return withUser(authHeader, me -> {
            Optional<Friendship> friendship = friendships.findById(id).filter(f -> f.isAccepted() && f.involves(me));
            if (friendship.isEmpty()) return notFound();
            User friend = friendship.get().other(me);
            return ResponseEntity.ok(new Comparison(friend.getUsername(), statsOf(me), statsOf(friend)));
        });
    }

    private PlayerStats statsOf(User user) {
        Map<GameType, StatsResponse> games = new EnumMap<>(GameType.class);
        for (GameType type : GameType.values()) games.put(type, gameResults.getStats(user, type));
        return new PlayerStats(games, sudokuStats.statsFor(user), pokerStats.statsFor(user),
                minesweeperStats.statsFor(user));
    }

    private ResponseEntity<?> withUser(String authHeader, Function<User, ResponseEntity<?>> action) {
        Optional<User> user = Optional.ofNullable(authHeader)
                .filter(h -> h.startsWith("Bearer "))
                .flatMap(h -> tokenService.resolveUserId(h.substring("Bearer ".length()).trim()))
                .flatMap(userRepository::findById);
        if (user.isEmpty()) return error(HttpStatus.UNAUTHORIZED, "Duhet të jesh i loguar.");
        return action.apply(user.get());
    }

    private ResponseEntity<?> notFound() {
        return error(HttpStatus.NOT_FOUND, "Kjo kërkesë ose miqësi nuk ekziston më.");
    }

    private ResponseEntity<?> error(HttpStatus status, String message) {
        return ResponseEntity.status(status).body(message);
    }
}
