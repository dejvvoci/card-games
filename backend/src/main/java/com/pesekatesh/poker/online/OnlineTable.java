package com.pesekatesh.poker.online;

import com.fasterxml.jackson.databind.JsonNode;
import com.pesekatesh.poker.engine.PokerTable;
import com.pesekatesh.poker.engine.PokerTypes.Action;
import com.pesekatesh.poker.engine.PokerTypes.ActionType;
import com.pesekatesh.poker.engine.PokerTypes.HandResult;
import com.pesekatesh.poker.engine.PokerTypes.PokerCard;
import com.pesekatesh.poker.engine.PokerTypes.PotResult;
import com.pesekatesh.poker.engine.PokerTypes.Seat;
import com.pesekatesh.poker.engine.PokerTypes.Street;
import com.pesekatesh.poker.engine.PokerTypes.TableConfig;
import com.pesekatesh.poker.engine.PokerTypes.ValidActions;
import com.pesekatesh.poker.online.OnlineMessages.Closed;
import com.pesekatesh.poker.online.OnlineMessages.ErrorMessage;
import com.pesekatesh.poker.online.OnlineMessages.RosterEntry;
import com.pesekatesh.poker.online.OnlineMessages.Snapshot;
import com.pesekatesh.poker.online.OnlineMessages.TableInfo;
import com.pesekatesh.poker.online.OnlineMessages.Turn;
import com.pesekatesh.poker.online.RateLimits.TokenBucket;

import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.IntUnaryOperator;
import java.util.function.LongSupplier;
import java.util.function.Supplier;
import java.util.regex.Pattern;

/**
 * Një tavolinë private online. SERVERI është autoriteti: dekun e përziejnë vetëm ai, klienti dërgon
 * vetëm veprimin, dhe çdo lojtar merr vetëm pamjen e vet. Gjithçka që ndryshon gjendjen kalon nga
 * metodat e sinkronizuara të kësaj klase (një kyç për tavolinë), kështu veprimi i lojtarit, timeout-i
 * dhe shkëputja nuk mund të përplasen.
 *
 * Koha vjen nga `clock`, dhe ecja përpara bëhet nga tick() — testet përdorin orë të rreme.
 */
public final class OnlineTable {

    public enum Phase { LOBBY, PLAYING, FINISHED }

    /** Të gjitha afatet në një vend; testet i përdorin të paracaktuarat me orë të rreme */
    public record Timing(long streetPauseMs, long handPauseMs, long sitOutActMs, long disconnectActMs,
                         long pingTimeoutMs, long reconnectGraceMs, long lobbyGraceMs, long expiryMs) {
        public static Timing defaults() {
            return new Timing(1_200, 6_000, 1_500, 8_000, 25_000, 5 * 60_000L, 60_000, 30 * 60_000L);
        }
    }

    public interface Listener {
        /** Ulësja u hoq: sekreti s'vlen më */
        void memberRemoved(String secret, String principal);

        void closed();
    }

    public record JoinResult(String playerId, String secret, boolean created) {}

    private static final Pattern NICKNAME = Pattern.compile("^[\\p{L}\\p{N}][\\p{L}\\p{N} ._\\-]{0,19}$");
    private static final int MAX_COMMAND_LENGTH = 2048;
    private static final int MISSED_TURNS_BEFORE_SITTING_OUT = 2;
    private static final SecureRandom SECRETS = new SecureRandom();

    private static final class Member {
        final String id;
        final String nickname;
        final Long userId;
        final String secret;
        int slot;
        boolean ready;
        boolean connected;
        boolean sittingOut;
        boolean leaving;
        String principal;
        long lastSeenMs;
        long disconnectedAtMs;
        long timeBankMs;
        int missedTurns;
        final TokenBucket bucket = new TokenBucket(10, 5);

        Member(String id, String nickname, Long userId, String secret, int slot) {
            this.id = id;
            this.nickname = nickname;
            this.userId = userId;
            this.secret = secret;
            this.slot = slot;
        }
    }

    private final String code;
    private final TableSettings settings;
    private final Long ownerUserId;
    private final LongSupplier clock;
    private final Supplier<List<PokerCard>> decks;
    private final IntUnaryOperator random;
    private final PokerPublisher publisher;
    private final ResultRecorder recorder;
    private final Timing timing;
    private final Listener listener;

    private final Map<String, Member> members = new LinkedHashMap<>();
    private Phase phase = Phase.LOBBY;
    private PokerTable table;
    private boolean closed;
    private int nextMemberNumber = 1;
    private String hostId;

    /** versioni i dorës: rritet me çdo veprim/ndryshim të motorit; veprimi i klientit duhet ta kthejë */
    private int version;
    /** numri rendor i dërgimeve: rritet me çdo transmetim */
    private long seq;
    private long lastActivityMs;

    private String turnOwner;
    private long turnStartMs;
    private long pauseUntilMs;
    private long nextHandAtMs;
    private int recordedHand;

    public OnlineTable(String code, TableSettings settings, Long ownerUserId, LongSupplier clock,
                       Supplier<List<PokerCard>> decks, IntUnaryOperator random, PokerPublisher publisher,
                       ResultRecorder recorder, Timing timing, Listener listener) {
        this.code = code;
        this.settings = settings;
        this.ownerUserId = ownerUserId;
        this.clock = clock;
        this.decks = decks;
        this.random = random;
        this.publisher = publisher;
        this.recorder = recorder;
        this.timing = timing;
        this.listener = listener;
        this.lastActivityMs = clock.getAsLong();
    }

    // ----------------------------------------------------------------------- pyetje

    public String code() { return code; }

    public Long ownerUserId() { return ownerUserId; }

    public TableSettings settings() { return settings; }

    public synchronized boolean isClosed() { return closed; }

    public synchronized Phase phase() { return phase; }

    public synchronized int version() { return version; }

    public synchronized long lastActivityMs() { return lastActivityMs; }

    public synchronized int seatedCount() {
        return (int) members.values().stream().filter(m -> !m.leaving).count();
    }

    /** Të dhënat publike për faqen e ftesës (pa asnjë sekret) */
    public synchronized Map<String, Object> publicInfo() {
        Map<String, Object> info = new LinkedHashMap<>();
        info.put("code", code);
        info.put("phase", phase.name());
        info.put("settings", settings);
        info.put("seated", seatedCount());
        info.put("joinable", !closed && phase == Phase.LOBBY && seatedCount() < settings.maxPlayers());
        List<String> names = new ArrayList<>();
        for (Member m : members.values()) {
            if (!m.leaving) names.add(m.nickname);
        }
        info.put("players", names);
        return info;
    }

    /** JSON-i që do të merrte ky lojtar tani (për testet dhe për "sync") */
    public synchronized String snapshotJson(String playerId) {
        Member m = members.get(playerId);
        if (m == null) throw new IllegalArgumentException("Lojtar i panjohur.");
        return Json.write(snapshotFor(m, clock.getAsLong()));
    }

    // ------------------------------------------------------------------ hyrje / dalje

    public synchronized JoinResult join(String nickname, Long userId, Integer requestedSlot) {
        ensureOpen();
        long now = clock.getAsLong();

        if (userId != null) {
            for (Member m : members.values()) {
                // i njëjti përdorues rikthehet (p.sh. nga pajisje tjetër) te ulësja e vet
                if (!m.leaving && userId.equals(m.userId)) return new JoinResult(m.id, m.secret, false);
            }
        }
        if (phase != Phase.LOBBY) throw PokerRequestException.conflict("started", "The game has already started.");
        if (seatedCount() >= settings.maxPlayers()) throw PokerRequestException.conflict("full", "The table is full.");

        String name;
        if (userId != null) {
            name = uniqueAccountName(nickname);
        } else {
            name = cleanNickname(nickname);
            if (nicknameTaken(name)) {
                throw PokerRequestException.conflict("nickname_taken", "That nickname is already taken at this table.");
            }
        }

        int slot = pickSlot(requestedSlot);
        Member member = new Member("u" + nextMemberNumber++, name, userId, newSecret(), slot);
        member.lastSeenMs = now;
        member.disconnectedAtMs = now;
        members.put(member.id, member);
        if (hostId == null) {
            hostId = member.id;
            member.ready = true;
        }
        lastActivityMs = now;
        broadcast(now);
        return new JoinResult(member.id, member.secret, true);
    }

    private boolean nicknameTaken(String name) {
        for (Member m : members.values()) {
            if (m.nickname.equalsIgnoreCase(name)) return true;
        }
        return false;
    }

    /** Emri i llogarisë pastrohet nga shenjat e palejuara dhe bëhet unik te tavolina (Ana, Ana 2, …) */
    private String uniqueAccountName(String username) {
        String base = username == null ? "" : username.strip().replaceAll("[^\\p{L}\\p{N} ._\\-]", "_");
        base = base.replaceAll("\\s+", " ");
        if (base.length() > 18) base = base.substring(0, 18).strip();
        if (base.isEmpty() || !Character.isLetterOrDigit(base.charAt(0))) base = "Player";
        String name = base;
        for (int n = 2; nicknameTaken(name); n++) name = base + " " + n;
        return name;
    }

    private static String cleanNickname(String raw) {
        String name = raw == null ? "" : raw.strip().replaceAll("\\s+", " ");
        if (!NICKNAME.matcher(name).matches()) {
            throw PokerRequestException.badRequest("Nickname: 1–20 letters, numbers, spaces, dots, dashes or underscores.");
        }
        return name;
    }

    private int pickSlot(Integer requested) {
        boolean[] used = new boolean[settings.maxPlayers()];
        for (Member m : members.values()) {
            if (!m.leaving) used[m.slot] = true;
        }
        if (requested != null) {
            if (requested < 0 || requested >= settings.maxPlayers()) throw PokerRequestException.badRequest("No such seat.");
            if (used[requested]) throw PokerRequestException.conflict("seat_taken", "That seat is taken.");
            return requested;
        }
        for (int i = 0; i < used.length; i++) {
            if (!used[i]) return i;
        }
        throw PokerRequestException.conflict("full", "The table is full.");
    }

    private static String newSecret() {
        byte[] bytes = new byte[24];
        SECRETS.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    /** Lidh një lidhje WebSocket me ulësjen; kthen Principal-in e mëparshëm (lidhja e vjetër zëvendësohet) */
    public synchronized String bind(String playerId, String principal) {
        Member m = members.get(playerId);
        if (closed || m == null || m.leaving) throw PokerRequestException.notFound("This seat is no longer available.");
        long now = clock.getAsLong();
        String previous = m.principal;
        if (previous != null && !previous.equals(principal)) {
            publisher.send(previous, Json.write(new Closed("closed", "replaced")));
        }
        m.principal = principal;
        m.connected = true;
        m.lastSeenMs = now;
        m.sittingOut = false;
        m.missedTurns = 0;
        broadcast(now);
        return previous;
    }

    /** Lidhja u mbyll: ulësja mbetet, por është "Sitting Out" dhe ka kohë të rikthehet */
    public synchronized void unbind(String principal) {
        for (Member m : members.values()) {
            if (principal.equals(m.principal) && m.connected) {
                markDisconnected(m, clock.getAsLong());
                return;
            }
        }
    }

    private void markDisconnected(Member m, long now) {
        m.connected = false;
        m.principal = null;
        m.disconnectedAtMs = now;
        if (phase == Phase.PLAYING) m.sittingOut = true;
        broadcast(now);
    }

    // ----------------------------------------------------------------------- komandat

    /** Pika e vetme ku hyjnë mesazhet e klientit; nuk hedh kurrë përjashtim jashtë */
    public synchronized void command(String playerId, String principal, String payload) {
        Member m = members.get(playerId);
        if (closed || m == null || m.leaving) return;
        long now = clock.getAsLong();
        if (m.principal != null && !m.principal.equals(principal)) {
            // lidhje e vjetër: ulësja tani ka një tjetër
            publisher.send(principal, Json.write(new ErrorMessage("error", "not_bound", "This connection has no seat.", version)));
            return;
        }
        m.lastSeenMs = now;
        if (m.principal == null) {
            // serveri e kishte hequr si të heshtur, por lidhja është ende gjallë dhe flet sërish
            m.principal = principal;
            m.connected = true;
            m.sittingOut = false;
            m.missedTurns = 0;
            broadcast(now);
        }
        try {
            if (!m.bucket.tryTake(now)) throw PokerRequestException.tooMany("Too many requests. Slow down.");
            JsonNode node = Json.parseObject(payload, MAX_COMMAND_LENGTH);
            String type = Json.string(node, "type");
            if (type == null) throw PokerRequestException.badRequest("Missing message type.");

            switch (type) {
                case "ping" -> { }
                case "sync" -> sendSnapshot(m, now);
                case "action" -> { lastActivityMs = now; onAction(m, node, now); }
                case "ready" -> { lastActivityMs = now; onReady(m, node, now); }
                case "move" -> { lastActivityMs = now; onMove(m, node, now); }
                case "start" -> { lastActivityMs = now; onStart(m, now); }
                case "show" -> { lastActivityMs = now; onShow(m, now); }
                case "sitIn" -> { lastActivityMs = now; onSitIn(m, now); }
                case "leave" -> { lastActivityMs = now; leave(m, now); }
                case "rematch" -> { lastActivityMs = now; onRematch(m, now); }
                default -> throw PokerRequestException.badRequest("Unknown message type.");
            }
        } catch (PokerRequestException e) {
            sendError(m, e.code(), e.getMessage());
        } catch (RuntimeException e) {
            // asnjë gabim i brendshëm s'duhet të lërë tavolinën në gjendje të ndërmjetme
            sendError(m, "server_error", "Something went wrong.");
        }
    }

    private void onAction(Member m, JsonNode node, long now) {
        if (phase != Phase.PLAYING) throw PokerRequestException.conflict("not_allowed", "There is no hand in progress.");
        int clientVersion = Json.requiredInteger(node, "version");
        JsonNode actionNode = node.get("action");
        if (actionNode == null || !actionNode.isObject()) throw PokerRequestException.badRequest("Missing action.");

        if (clientVersion != version) {
            // i vjetër (ose i përsëritur): s'zbatohet kurrë; klienti merr gjendjen e re
            sendError(m, "stale_version", "The table has moved on. Your action was not applied.");
            sendSnapshot(m, now);
            return;
        }
        if (!m.id.equals(table.actorId())) throw PokerRequestException.conflict("not_your_turn", "It is not your turn.");

        Action action = parseAction(actionNode);
        long overage = Math.max(0, now - (turnStartMs + settings.turnSeconds() * 1000L));
        try {
            table.apply(m.id, action);
        } catch (IllegalArgumentException | IllegalStateException e) {
            throw PokerRequestException.conflict("invalid_action", "That action is not allowed right now.");
        }
        // koha e përdorur mbi afatin bazë zbritet nga time bank
        m.timeBankMs = Math.max(0, m.timeBankMs - overage);
        m.missedTurns = 0;
        m.sittingOut = false;
        afterEngineChange(now);
        broadcast(now);
    }

    private static Action parseAction(JsonNode node) {
        String typeName = Json.string(node, "type");
        if (typeName == null) throw PokerRequestException.badRequest("Missing action type.");
        ActionType type;
        try {
            type = ActionType.fromJson(typeName);
        } catch (IllegalArgumentException e) {
            throw PokerRequestException.badRequest("Unknown action.");
        }
        Integer amount = Json.integer(node, "amount");
        boolean sized = type == ActionType.BET || type == ActionType.RAISE;
        if (sized && amount == null) throw PokerRequestException.badRequest("This action needs an amount.");
        if (!sized && amount != null) throw PokerRequestException.badRequest("This action takes no amount.");
        return sized ? Action.of(type, amount) : Action.of(type);
    }

    private void onReady(Member m, JsonNode node, long now) {
        if (phase != Phase.LOBBY) throw PokerRequestException.conflict("not_allowed", "The game has already started.");
        boolean ready = Json.requiredBoolean(node, "ready");
        m.ready = m.id.equals(hostId) || ready;
        broadcast(now);
    }

    private void onMove(Member m, JsonNode node, long now) {
        if (phase != Phase.LOBBY) throw PokerRequestException.conflict("not_allowed", "Seats can only be changed in the waiting room.");
        int slot = Json.requiredInteger(node, "slot");
        if (slot < 0 || slot >= settings.maxPlayers()) throw PokerRequestException.badRequest("No such seat.");
        for (Member other : members.values()) {
            if (!other.leaving && other != m && other.slot == slot) {
                throw PokerRequestException.conflict("seat_taken", "That seat is taken.");
            }
        }
        m.slot = slot;
        broadcast(now);
    }

    private void onStart(Member m, long now) {
        if (!m.id.equals(hostId)) throw PokerRequestException.forbidden("not_host", "Only the host can start the game.");
        if (phase != Phase.LOBBY) throw PokerRequestException.conflict("not_allowed", "The game has already started.");
        List<Member> seated = members.values().stream().filter(x -> !x.leaving).toList();
        if (seated.size() < 2) throw PokerRequestException.conflict("not_enough_players", "At least 2 players are needed.");
        for (Member other : seated) {
            if (!other.id.equals(hostId) && (!other.ready || !other.connected)) {
                throw PokerRequestException.conflict("not_ready", "Everyone has to be connected and ready.");
            }
        }

        List<Seat> seats = seated.stream()
                .sorted(Comparator.comparingInt((Member x) -> x.slot))
                .map(x -> new Seat(x.id, x.nickname, false))
                .toList();
        table = new PokerTable(seats,
                new TableConfig(settings.smallBlind(), settings.bigBlind(), settings.startingStack()),
                random.applyAsInt(seats.size()));
        for (Member other : seated) {
            other.timeBankMs = settings.timeBankSeconds() * 1000L;
            other.missedTurns = 0;
            other.sittingOut = false;
        }
        phase = Phase.PLAYING;
        recordedHand = 0;
        startHand(now);
        broadcast(now);
    }

    private void onShow(Member m, long now) {
        if (phase != Phase.PLAYING || !table.canShow(m.id)) {
            throw PokerRequestException.conflict("not_allowed", "You cannot show your cards now.");
        }
        table.show(m.id);
        version++;
        broadcast(now);
    }

    private void onSitIn(Member m, long now) {
        m.sittingOut = false;
        m.missedTurns = 0;
        broadcast(now);
    }

    private void onRematch(Member m, long now) {
        if (!m.id.equals(hostId)) throw PokerRequestException.forbidden("not_host", "Only the host can start a rematch.");
        if (phase != Phase.FINISHED) throw PokerRequestException.conflict("not_allowed", "The game is not over.");
        members.values().removeIf(x -> x.leaving);
        for (Member other : members.values()) {
            other.ready = other.id.equals(hostId);
            other.sittingOut = false;
            other.missedTurns = 0;
        }
        table = null;
        turnOwner = null;
        phase = Phase.LOBBY;
        version++;
        broadcast(now);
    }

    // ------------------------------------------------------------------- largimi

    private void leave(Member m, long now) {
        // e mbyllim lidhjen e atij që po largohet para çdo gjëje tjetër
        String principal = m.principal;
        m.principal = null;
        m.connected = false;
        if (principal != null) publisher.send(principal, Json.write(new Closed("closed", "left")));
        listener.memberRemoved(m.secret, principal);

        if (phase == Phase.PLAYING) {
            // çipat e tij hiqen nga loja kur dora mbaron; në dorën aktuale bën fold kur vjen radha
            m.leaving = true;
            m.ready = false;
        } else {
            members.remove(m.id);
        }
        if (m.id.equals(hostId)) hostId = nextHost();
        if (hostId == null) {
            close("empty");
            return;
        }
        Member host = members.get(hostId);
        if (phase == Phase.LOBBY) host.ready = true;
        broadcast(now);
    }

    private String nextHost() {
        for (Member m : members.values()) {
            if (!m.leaving && m.connected) return m.id;
        }
        for (Member m : members.values()) {
            if (!m.leaving) return m.id;
        }
        return null;
    }

    // ------------------------------------------------------------- rrjedha e lojës

    private void startHand(long now) {
        if (table.handNumber() > 0) maybeRaiseBlinds();
        table.startHand(decks.get());
        afterEngineChange(now);
    }

    private void maybeRaiseBlinds() {
        int every = settings.blindsUpEveryHands();
        if (every == 0 || table.handNumber() % every != 0) return;
        TableConfig c = table.config();
        if ((long) c.bigBlind() * 2 <= settings.startingStack()) table.setBlinds(c.smallBlind() * 2, c.bigBlind() * 2);
    }

    /** Pas çdo ndryshimi të motorit: kush ka radhën, pauza para fazës tjetër, ose fundi i dorës */
    private void afterEngineChange(long now) {
        version++;
        if (table.street() == Street.HAND_END) {
            turnOwner = null;
            nextHandAtMs = now + timing.handPauseMs();
            recordHandResults();
        } else if (table.actorId() == null) {
            turnOwner = null;
            pauseUntilMs = now + timing.streetPauseMs();
        } else {
            turnOwner = table.actorId();
            turnStartMs = now;
        }
    }

    private void recordHandResults() {
        int hand = table.handNumber();
        if (hand == recordedHand) return;
        recordedHand = hand;
        HandResult result = table.result();
        Map<String, Long> won = new HashMap<>();
        for (PotResult pot : result.pots()) {
            pot.shares().forEach((id, share) -> won.merge(id, (long) share, Long::sum));
        }
        for (Member m : members.values()) {
            if (m.userId == null || !table.inHand(m.id)) continue;
            // userId në clientId: pa të, dy lojtarë të së njëjtës dorë do të përplaseshin te unique
            recorder.record(m.userId, "online:" + code + ":" + hand + ":" + m.userId, won.getOrDefault(m.id, 0L));
        }
    }

    /** Heq çipat e atyre që u larguan; kthen true kur loja ka mbaruar */
    private boolean settleBetweenHands(long now) {
        for (Member m : new ArrayList<>(members.values())) {
            if (m.leaving) {
                table.removeChips(m.id);
                members.remove(m.id);
            }
        }
        if (table.isGameOver()) {
            phase = Phase.FINISHED;
            turnOwner = null;
            version++;
            broadcast(now);
            return true;
        }
        return false;
    }

    // ------------------------------------------------------------------------- tick

    /** Thirret shpesh nga planifikuesi: kohëmatësit, shkëputjet, pauzat midis fazave, skadimi */
    public synchronized void tick() {
        if (closed) return;
        long now = clock.getAsLong();

        for (Member m : new ArrayList<>(members.values())) {
            if (m.connected && now - m.lastSeenMs > timing.pingTimeoutMs()) markDisconnected(m, now);
        }
        for (Member m : new ArrayList<>(members.values())) {
            long grace = phase == Phase.LOBBY ? timing.lobbyGraceMs() : timing.reconnectGraceMs();
            if (!m.leaving && !m.connected && now - m.disconnectedAtMs > grace && members.containsKey(m.id)) {
                leave(m, now);
                if (closed) return;
            }
        }
        if (now - lastActivityMs > timing.expiryMs()) {
            close("expired");
            return;
        }
        int guard = 0;
        while (phase == Phase.PLAYING && progress(now) && guard++ < 50) {
            // një hap i vetëm për çdo kalim; kufiri mbron nga cikli i pafund
        }
    }

    /** Një hap automatik të lojës; kthen true kur ndryshoi diçka */
    private boolean progress(long now) {
        if (table.street() == Street.HAND_END) {
            if (now < nextHandAtMs) return false;
            if (settleBetweenHands(now)) return false;
            startHand(now);
            broadcast(now);
            return true;
        }
        if (table.actorId() == null) {
            if (now < pauseUntilMs) return false;
            table.advance();
            afterEngineChange(now);
            broadcast(now);
            return true;
        }

        Member m = members.get(turnOwner);
        if (m == null) return false;
        long baseDeadline = turnStartMs + settings.turnSeconds() * 1000L;
        long hardDeadline = baseDeadline + m.timeBankMs;

        boolean timedOut = now >= hardDeadline;
        boolean absent = !m.connected && now - Math.max(turnStartMs, m.disconnectedAtMs) >= timing.disconnectActMs();
        boolean sittingOut = m.connected && m.sittingOut && now - turnStartMs >= timing.sitOutActMs();
        if (!m.leaving && !timedOut && !absent && !sittingOut) return false;

        if (timedOut && !m.leaving) {
            m.timeBankMs = 0;
            m.missedTurns++;
            if (m.missedTurns >= MISSED_TURNS_BEFORE_SITTING_OUT) m.sittingOut = true;
        }
        ValidActions valid = table.validActions(m.id);
        // Check kur lejohet, përndryshe Fold; një lojtar që largohet gjithnjë bën fold nëse s'ka check falas
        table.apply(m.id, valid.check() ? Action.of(ActionType.CHECK) : Action.of(ActionType.FOLD));
        afterEngineChange(now);
        broadcast(now);
        return true;
    }

    // ------------------------------------------------------------------------- mbyllja

    public synchronized void close(String reason) {
        if (closed) return;
        closed = true;
        for (Member m : members.values()) {
            if (m.principal != null) publisher.send(m.principal, Json.write(new Closed("closed", reason)));
            listener.memberRemoved(m.secret, m.principal);
            m.principal = null;
        }
        listener.closed();
    }

    private void ensureOpen() {
        if (closed) throw PokerRequestException.notFound("This table is closed.");
    }

    // ----------------------------------------------------------------------- dërgimi

    private void broadcast(long now) {
        seq++;
        for (Member m : members.values()) {
            if (m.principal != null && !m.leaving) publisher.send(m.principal, Json.write(snapshotFor(m, now)));
        }
    }

    private void sendSnapshot(Member m, long now) {
        if (m.principal != null) publisher.send(m.principal, Json.write(snapshotFor(m, now)));
    }

    private void sendError(Member m, String code, String message) {
        if (m.principal != null) publisher.send(m.principal, Json.write(new ErrorMessage("error", code, message, version)));
    }

    private Snapshot snapshotFor(Member viewer, long now) {
        List<RosterEntry> roster = new ArrayList<>();
        for (Member m : members.values()) {
            roster.add(new RosterEntry(m.id, m.nickname, m.slot, m.id.equals(hostId), m.ready, m.connected,
                    m.sittingOut, m.leaving, m.userId != null, m.timeBankMs));
        }
        roster.sort(Comparator.comparingInt(RosterEntry::slot));

        boolean playing = table != null;
        TableConfig blinds = playing ? table.config()
                : new TableConfig(settings.smallBlind(), settings.bigBlind(), settings.startingStack());
        Integer blindsUpAfter = null;
        int every = settings.blindsUpEveryHands();
        if (every > 0 && playing && (long) blinds.bigBlind() * 2 <= settings.startingStack()) {
            blindsUpAfter = (table.handNumber() / every + 1) * every;
        }

        Turn turn = null;
        ValidActions actions = null;
        if (phase == Phase.PLAYING && turnOwner != null && table.actorId() != null) {
            Member actor = members.get(turnOwner);
            long base = turnStartMs + settings.turnSeconds() * 1000L;
            long hard = base + (actor == null ? 0 : actor.timeBankMs);
            turn = new Turn(turnOwner, Math.max(0, hard - now), Math.max(0, base - now),
                    actor == null ? 0 : actor.timeBankMs);
            if (viewer.id.equals(turnOwner)) actions = table.validActions(viewer.id);
        }
        boolean canShow = phase == Phase.PLAYING && table.canShow(viewer.id);
        Long nextHandIn = phase == Phase.PLAYING && table.street() == Street.HAND_END
                ? Math.max(0, nextHandAtMs - now) : null;
        String winner = phase == Phase.FINISHED ? table.championId() : null;

        return new Snapshot("snapshot", seq, version, phase.name(),
                new TableInfo(code, settings, blinds, hostId, viewer.id, blindsUpAfter),
                roster, playing ? table.publicState(viewer.id) : null, turn, actions, canShow, nextHandIn, winner);
    }
}
