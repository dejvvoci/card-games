package com.pesekatesh.poker.online;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.pesekatesh.poker.engine.Deck;
import com.pesekatesh.poker.engine.PokerTypes.PokerCard;
import com.pesekatesh.poker.online.OnlineTable.Timing;
import com.pesekatesh.poker.online.PokerTableService.Joined;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.concurrent.atomic.AtomicLong;

/**
 * Tavolinë online e plotë pa rrjet: ora është e rreme, dekët janë të njohura nga testi dhe çdo
 * mesazh që serveri i dërgon klientëve ruhet si tekst JSON — pikërisht ajo që do të merrte klienti.
 */
final class Harness {

    static final ObjectMapper JSON = new ObjectMapper();

    /** node: i njëjti JSON i parsuar një herë, që testet e gjata të mos e parsojnë sërish */
    record Sent(String principal, String json, JsonNode node) {}

    record Result(long userId, String clientId, long potWon) {}

    /** Një klient: i njeh sekretin e vet dhe lidhjen e tanishme */
    static final class Player {
        final String name;
        final String id;
        final String secret;
        String principal;
        final List<String> principals = new ArrayList<>();

        Player(String name, Joined joined) {
            this.name = name;
            this.id = joined.playerId();
            this.secret = joined.seatSecret();
        }
    }

    final AtomicLong now = new AtomicLong(1_700_000_000_000L);
    final List<Sent> sent = new ArrayList<>();
    final List<Result> results = new ArrayList<>();
    final List<List<PokerCard>> dealtDecks = new ArrayList<>();
    final List<Player> players = new ArrayList<>();
    private final Map<String, JsonNode> lastSnapshot = new HashMap<>();
    private final Map<String, JsonNode> lastError = new HashMap<>();
    private final Map<String, Integer> errors = new HashMap<>();
    private final Deque<List<PokerCard>> scripted = new ArrayDeque<>();
    private final Random shuffle;
    final PokerTableService service;
    private int principalCounter;
    private int ipCounter;
    String code;

    Harness(long seed) {
        this(seed, Timing.defaults());
    }

    Harness(long seed, Timing timing) {
        this.shuffle = new Random(seed);
        this.service = new PokerTableService(
                this::record,
                (userId, clientId, potWon) -> results.add(new Result(userId, clientId, potWon)),
                now::get,
                this::nextDeck,
                n -> 0,
                timing);
    }

    private void record(String principal, String json) {
        JsonNode node = parse(json);
        sent.add(new Sent(principal, json, node));
        String type = node.path("type").asText();
        if (type.equals("snapshot")) {
            lastSnapshot.merge(principal, node, (old, fresh) -> fresh.get("seq").asLong() >= old.get("seq").asLong() ? fresh : old);
        } else if (type.equals("error")) {
            lastError.put(principal, node);
            errors.merge(principal, 1, Integer::sum);
        }
    }

    private List<PokerCard> nextDeck() {
        List<PokerCard> deck = scripted.isEmpty() ? Deck.shuffled(shuffle::nextInt) : Deck.completed(scripted.poll());
        dealtDecks.add(deck);
        return deck;
    }

    /** Dekët e radhës në rendin e ndarjes (letrat e para, pastaj board); të tjerat plotësohen vetë */
    Harness script(String... prefixes) {
        for (String prefix : prefixes) scripted.add(PokerCard.list(prefix));
        return this;
    }

    // ----------------------------------------------------------------- lojtarët

    Player host(TableSettings settings) {
        Joined joined = service.create(1L, "Host", settings, nextIp());
        code = joined.code();
        Player player = new Player("Host", joined);
        players.add(player);
        return player;
    }

    Player guest(String nickname) {
        Player player = new Player(nickname, service.join(code, nickname, null, null, nextIp()));
        players.add(player);
        return player;
    }

    Player account(long userId, String username) {
        Player player = new Player(username, service.join(code, username, userId, null, nextIp()));
        players.add(player);
        return player;
    }

    private String nextIp() {
        return "10.0.0." + (++ipCounter);
    }

    void connect(Player player) {
        player.principal = "poker-test-" + (++principalCounter);
        player.principals.add(player.principal);
        service.bind(player.secret, player.principal);
        send(player, "{\"type\":\"sync\"}");
    }

    void disconnect(Player player) {
        service.unbind(player.principal);
        player.principal = null;
    }

    void send(Player player, String json) {
        service.command(player.principal, json);
    }

    void sendAs(String principal, String json) {
        service.command(principal, json);
    }

    /** Koha ecën në hapa të vegjël; të gjithë ata që janë lidhur dërgojnë "ping" si klienti i vërtetë */
    void advance(long ms) {
        advanceExcept(ms);
    }

    /** Njësoj, por disa lidhje mbeten të heshtura (të varura) */
    void advanceExcept(long ms, Player... silent) {
        long left = ms;
        while (left > 0) {
            long step = Math.min(left, 5_000);
            for (Player p : players) {
                if (p.principal != null && !List.of(silent).contains(p)) service.command(p.principal, "{\"type\":\"ping\"}");
            }
            now.addAndGet(step);
            service.tickAll();
            left -= step;
        }
    }

    /** Ajo që do t'i dërgohej këtij lojtari tani, pa kërkuar lidhje */
    JsonNode peek(Player player) {
        return parse(table().snapshotJson(player.id));
    }

    OnlineTable table() {
        return service.table(code);
    }

    // ---------------------------------------------------------------- mesazhet

    JsonNode parse(String json) {
        try {
            return JSON.readTree(json);
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    List<JsonNode> messagesTo(Player player) {
        List<JsonNode> messages = new ArrayList<>();
        for (Sent s : sent) {
            if (player.principals.contains(s.principal())) messages.add(s.node());
        }
        return messages;
    }

    /** Gjendja e fundit që ka marrë ky klient (sipas seq më të lartë) */
    JsonNode snapshot(Player player) {
        JsonNode last = null;
        for (String principal : player.principals) {
            JsonNode candidate = lastSnapshot.get(principal);
            if (candidate != null && (last == null || candidate.get("seq").asLong() >= last.get("seq").asLong())) last = candidate;
        }
        return last;
    }

    JsonNode lastError(Player player) {
        JsonNode last = null;
        for (String principal : player.principals) {
            if (lastError.containsKey(principal)) last = lastError.get(principal);
        }
        return last;
    }

    int errorCount(Player player) {
        int count = 0;
        for (String principal : player.principals) count += errors.getOrDefault(principal, 0);
        return count;
    }

    /** Lojtari që ka radhën sipas gjendjes që sapo i dërgoi serveri atij vetë */
    Player actor() {
        for (Player p : players) {
            if (p.principal == null) continue;
            JsonNode s = snapshot(p);
            if (s != null && !s.get("actions").isNull()) return p;
        }
        return null;
    }

    void actJson(Player player, String actionJson) {
        JsonNode s = snapshot(player);
        send(player, "{\"type\":\"action\",\"version\":" + s.get("version").asInt() + ",\"action\":" + actionJson + "}");
    }

    void act(Player player, String type, Integer amount) {
        actJson(player, amount == null ? "{\"type\":\"" + type + "\"}" : "{\"type\":\"" + type + "\",\"amount\":" + amount + "}");
    }

    /** Kalon kohën (pauzat midis fazave) derisa dikush ka radhën */
    Player untilActor() {
        for (int i = 0; i < 60; i++) {
            Player actor = actor();
            if (actor != null) return actor;
            advance(1_300);
        }
        throw new AssertionError("Askush s'mori radhën");
    }

    void untilPhase(String phase) {
        for (int i = 0; i < 200; i++) {
            if (players.stream().anyMatch(p -> p.principal != null && snapshot(p) != null && phase.equals(snapshot(p).get("phase").asText()))) return;
            advance(1_300);
        }
        throw new AssertionError("Faza " + phase + " s'erdhi");
    }

    /** Lidh të gjithë, të ftuarit shënohen gati dhe host-i e fillon lojën */
    void startGame() {
        for (Player p : players) connect(p);
        for (Player p : players.subList(1, players.size())) send(p, "{\"type\":\"ready\",\"ready\":true}");
        send(players.get(0), "{\"type\":\"start\"}");
    }

    static TableSettings settings(int stack, int sb, int bb, int maxPlayers) {
        return new TableSettings(stack, sb, bb, maxPlayers, 30, 60, 0);
    }
}
