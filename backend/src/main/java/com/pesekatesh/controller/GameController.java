package com.pesekatesh.controller;

import com.pesekatesh.dto.*;
import com.pesekatesh.model.*;
import com.pesekatesh.service.*;
import com.pesekatesh.stats.GameResultService;
import com.pesekatesh.user.AuthTokenService;
import org.springframework.messaging.handler.annotation.DestinationVariable;
import org.springframework.messaging.handler.annotation.MessageMapping;
import org.springframework.messaging.handler.annotation.Payload;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Controller;

import java.util.List;
import java.util.UUID;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

@Controller
public class GameController {

    private final RoomManager roomManager;
    private final GameService gameService;
    private final BotService botService;
    private final SimpMessagingTemplate messagingTemplate;
    private final AuthTokenService authTokenService;
    private final GameResultService gameResultService;
    private final ScheduledExecutorService botScheduler = Executors.newSingleThreadScheduledExecutor();

    public GameController(RoomManager roomManager, GameService gameService,
                           BotService botService, SimpMessagingTemplate messagingTemplate,
                           AuthTokenService authTokenService, GameResultService gameResultService) {
        this.roomManager = roomManager;
        this.gameService = gameService;
        this.botService = botService;
        this.messagingTemplate = messagingTemplate;
        this.authTokenService = authTokenService;
        this.gameResultService = gameResultService;
    }

    // Mesazhet e klientëve dhe detyrat e BOT-eve vijnë nga thread-e të ndryshme: çdo lexim ose ndryshim
    // i gjendjes së një dhome bëhet brenda `synchronized (state)`.

    // ============================================================
    //  1) JOIN ROOM  (Multiplayer real ose Solo me bot-e)
    // ============================================================
    @MessageMapping("/join/{roomId}")
    public void joinRoom(@DestinationVariable String roomId, @Payload JoinMessage msg) {
        boolean preference = !Boolean.FALSE.equals(msg.getShtatatEveryRound());
        GameSession session = roomManager.getOrCreateRoom(roomId, msg.isSoloVsBots(), preference);
        GameState state = session.getState();

        synchronized (state) {
            boolean alreadyIn = state.getPlayers().stream().anyMatch(p -> p.getId().equals(msg.getPlayerId()));
            if (!alreadyIn && session.isFull()) {
                sendPrivateError(msg.getPlayerId(), "Dhoma është plot — loja ka filluar tashmë.");
                return;
            }

            // getOrCreateRoom vendos shtatatEveryRound vetëm herën e parë që krijohet dhoma (computeIfAbsent).
            // Nëse dhoma ekzistonte tashmë por loja s'ka filluar, sinkronizoje me zgjedhjen e lojtarit që po hyn.
            // Kush vjen nga linku i ftesës s'ka zgjedhur asgjë (null) dhe s'e ndryshon.
            if (state.getPhase() == GamePhase.WAITING_FOR_PLAYERS && msg.getShtatatEveryRound() != null) {
                state.setShtatatEveryRound(msg.getShtatatEveryRound());
            }

            if (!alreadyIn) {
                int seat = state.getPlayers().size();
                Player player = new Player(msg.getPlayerId(), msg.getUsername(), false, seat);
                player.setUserId(authTokenService.resolveUserId(msg.getAuthToken()).orElse(null));
                state.getPlayers().add(player);
            }

            // SOLO MODE: plotëso menjëherë me 3 bot-e
            if (msg.isSoloVsBots()) {
                fillRemainingSeatsWithBots(state);
            } else {
                // MULTIPLAYER: nëse brenda 60s nga hapja e dhomës vendet s'plotësohen me lojtarë të vërtetë,
                // plotësohen automatikisht me BOT dhe loja fillon
                scheduleLobbyBotFillIfNeeded(session);
            }

            broadcastState(state);
            startMatchIfReady(session);
        }
    }

    /** Plotëson vendet bosh të mbetura me BOT (deri në 4 lojtarë) */
    private void fillRemainingSeatsWithBots(GameState state) {
        while (state.getPlayers().size() < 4) {
            int seat = state.getPlayers().size();
            state.getPlayers().add(new Player("bot-" + UUID.randomUUID(), "Bot " + seat, true, seat));
        }
    }

    /** Kur dhoma është plot (4 lojtarë, real ose BOT), fillo lojën nëse ende s'ka filluar */
    private void startMatchIfReady(GameSession session) {
        GameState state = session.getState();
        if (session.isFull() && state.getPhase() == GamePhase.WAITING_FOR_PLAYERS) {
            state.setRoundNumber(1);
            gameService.dealNewRound(state, 0);
            broadcastState(state);
            triggerBotTurnIfNeeded(session);
        }
    }

    /** Planifikon, vetëm një herë për këtë dhomë, mbushjen me BOT pas LOBBY_BOT_FILL_SECONDS */
    private void scheduleLobbyBotFillIfNeeded(GameSession session) {
        GameState state = session.getState();
        if (!state.markLobbyTimerScheduled()) return; // tashmë e planifikuar

        long delayMs = Math.max(0, state.getLobbyDeadlineEpochMs() - System.currentTimeMillis());
        botScheduler.schedule(() -> {
            synchronized (state) {
                if (state.getPhase() != GamePhase.WAITING_FOR_PLAYERS) return; // loja tashmë filloi vetë
                fillRemainingSeatsWithBots(state);
                broadcastState(state);
                startMatchIfReady(session);
            }
        }, delayMs, TimeUnit.MILLISECONDS);
    }

    // ============================================================
    //  4) READY (gati për raundin tjetër, pas ROUND_FINISHED)
    // ============================================================
    @MessageMapping("/ready/{roomId}")
    public void markReady(@DestinationVariable String roomId, @Payload MoveMessage msg) {
        GameSession session = requireRoom(roomId);
        GameState state = session.getState();

        synchronized (state) {
            if (state.getPhase() != GamePhase.ROUND_FINISHED) return;

            state.getReadyPlayerIds().add(msg.getPlayerId());
            broadcastState(state);

            boolean allHumansReady = state.getPlayers().stream()
                    .filter(p -> !p.isBot())
                    .allMatch(p -> state.getReadyPlayerIds().contains(p.getId()));
            if (!allHumansReady) return;

            gameService.advanceToNextRoundOrFinish(state);
            broadcastState(state);
            triggerBotTurnIfNeeded(session); // raundi/tiebreak-u i ri mund të fillojë me radhë të një bot-i
        }
    }

    // ============================================================
    //  2) PLAY CARD  (Kate 1-4 ose Kati 5 - Shtatat)
    // ============================================================
    @MessageMapping("/play/{roomId}")
    public void playCard(@DestinationVariable String roomId, @Payload MoveMessage msg) {
        GameSession session = requireRoom(roomId);
        GameState state = session.getState();
        Card card = new Card(Suit.valueOf(msg.getSuit()), msg.getRank());

        synchronized (state) {
            Player player = findPlayer(state, msg.getPlayerId());
            try {
                if (state.getPhase() == GamePhase.KATI_5_SHTATAT) {
                    gameService.playCardKati5(state, player, card);
                } else {
                    gameService.playCardKate1to4(state, player, card);
                }
            } catch (IllegalStateException ex) {
                sendPrivateError(msg.getPlayerId(), ex.getMessage());
                return;
            }

            broadcastState(state);
            triggerBotTurnIfNeeded(session);
        }
    }

    // ============================================================
    //  3) TRADE CARD  (lojtari pasardhës i jep një letër atij që s'ka çfarë të luajë)
    // ============================================================
    @MessageMapping("/trade/{roomId}")
    public void tradeCard(@DestinationVariable String roomId, @Payload MoveMessage msg) {
        GameSession session = requireRoom(roomId);
        GameState state = session.getState();
        Card card = new Card(Suit.valueOf(msg.getSuit()), msg.getRank());

        synchronized (state) {
            Player giver = findPlayer(state, msg.getPlayerId());
            Player blocked = findPlayer(state, msg.getTargetPlayerId());
            try {
                gameService.tradeCard(state, giver, card, blocked);
            } catch (IllegalStateException ex) {
                sendPrivateError(msg.getPlayerId(), ex.getMessage());
                return;
            }
            broadcastState(state);
            triggerBotTurnIfNeeded(session);
        }
    }

    // ============================================================
    //  LOGJIKA E BOT-EVE (ekzekutohet plotësisht në Backend)
    // ============================================================
    private void triggerBotTurnIfNeeded(GameSession session) {
        GameState state = session.getState();
        if (state.getPhase() != GamePhase.KATE_1_4 && state.getPhase() != GamePhase.KATI_5_SHTATAT) return;

        // Rasti i veçantë: dikush është i bllokuar te Shtatat -> vetë dhënësi (mund të jetë bot) i jep letrën
        if (state.getPhase() == GamePhase.KATI_5_SHTATAT && state.getBlockedPlayerSeat() != -1) {
            int blockedSeat = state.getBlockedPlayerSeat();
            int giverSeat = state.getBlockedGiverSeat();
            Player giver = giverSeat != -1 ? state.getPlayerBySeat(giverSeat) : null;
            if (giver != null && giver.isBot()) {
                botScheduler.schedule(() -> {
                    synchronized (state) {
                        Player blockedP = state.getPlayerBySeat(blockedSeat);
                        try {
                            Card give = botService.chooseCardToGiveWhenBlocked(state, giver, gameService);
                            gameService.tradeCard(state, giver, give, blockedP);
                        } catch (IllegalStateException ignored) { return; /* gjendja ndryshoi ndërkohë */ }
                        broadcastState(state);
                        triggerBotTurnIfNeeded(session);
                    }
                }, 1200, TimeUnit.MILLISECONDS);
            }
            return;
        }

        Player current = state.getCurrentPlayer();
        if (current == null || !current.isBot()) return;

        botScheduler.schedule(() -> {
            synchronized (state) {
                try {
                    if (state.getPhase() == GamePhase.KATE_1_4) {
                        Card choice = botService.chooseCardKate1to4(state, current, gameService);
                        gameService.playCardKate1to4(state, current, choice);
                    } else if (state.getPhase() == GamePhase.KATI_5_SHTATAT) {
                        botService.chooseCardKati5(state, current, gameService)
                                .ifPresent(choice -> gameService.playCardKati5(state, current, choice));
                    }
                } catch (IllegalStateException ignored) { return; /* gjendja ndryshoi ndërkohë */ }

                broadcastState(state);
                triggerBotTurnIfNeeded(session); // vazhdon zinxhirin nëse edhe lojtari tjetër është bot
            }
        }, 800, TimeUnit.MILLISECONDS);
    }

    // ============================================================
    //  HELPERS
    // ============================================================
    private GameSession requireRoom(String roomId) {
        GameSession s = roomManager.getRoom(roomId);
        if (s == null) throw new IllegalStateException("Dhoma nuk ekziston: " + roomId);
        return s;
    }

    private Player findPlayer(GameState state, String playerId) {
        return state.getPlayers().stream()
                .filter(p -> p.getId().equals(playerId))
                .findFirst()
                .orElseThrow(() -> new IllegalStateException("Lojtari s'u gjet: " + playerId));
    }

    /** Dërgon gjendjen (të personalizuar - fsheh duart e të tjerëve) çdo lojtari individualisht */
    private void broadcastState(GameState state) {
        for (Player p : state.getPlayers()) {
            if (p.isBot()) continue;
            GameStateDto dto = GameStateDto.from(state, p.getId());
            messagingTemplate.convertAndSendToUser(p.getId(), "/queue/game-state", dto);
        }
        // Version publik (pa asnjë dorë) për ekranin e tavolinës / spektatorë
        messagingTemplate.convertAndSend("/topic/room/" + state.getRoomId(), GameStateDto.from(state, null));

        // Ndeshja sapo mbaroi -> regjistro historikun e statistikave (vetëm një herë) për lojtarët e loguar
        if (state.getPhase() == GamePhase.GAME_OVER && state.markResultsRecorded()) {
            gameResultService.recordPesekateshResult(state);
        }
    }

    private void sendPrivateError(String playerId, String message) {
        messagingTemplate.convertAndSendToUser(playerId, "/queue/errors", message);
    }
}
