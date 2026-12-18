package com.pesekatesh.poker.online;

import com.pesekatesh.poker.engine.Deck;
import com.pesekatesh.poker.engine.PokerTypes.PokerCard;
import com.pesekatesh.poker.online.OnlineMessages.ErrorMessage;
import com.pesekatesh.poker.online.OnlineTable.Timing;
import com.pesekatesh.poker.online.RateLimits.SlidingWindow;
import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.security.SecureRandom;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.function.IntUnaryOperator;
import java.util.function.LongSupplier;
import java.util.function.Supplier;
import java.util.regex.Pattern;

/**
 * Regjistri i tavolinave online në kujtesë: krijimi, hyrja me kod ftese, lidhja e seancave
 * WebSocket me ulësjet dhe ecja e kohës. Një rinisje e serverit i fshin tavolinat (sikurse tokenat).
 */
@Service
public class PokerTableService {

    private static final Logger LOG = LoggerFactory.getLogger(PokerTableService.class);

    /** Pa shkronja e shifra që ngatërrohen (0/O, 1/I/L): kodi shkruhet lehtë me dorë */
    private static final String CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
    static final int CODE_LENGTH = 10;
    private static final Pattern CODE_FORMAT = Pattern.compile("^[A-Z0-9]{8,16}$");

    static final int MAX_TABLES = 100;
    static final int MAX_OPEN_TABLES_PER_USER = 3;

    /** Ulësja që zotëron një sekret ose një lidhje */
    public record SeatRef(String code, String playerId) {}

    public record Joined(String code, String playerId, String seatSecret) {}

    private final Map<String, OnlineTable> tables = new ConcurrentHashMap<>();
    /** sekreti i ulëses → ulësja; sekreti jepet vetëm nga REST-i dhe s'del kurrë në mesazhet e lojës */
    private final Map<String, SeatRef> secrets = new ConcurrentHashMap<>();
    /** Principal-i i lidhjes WebSocket → ulësja */
    private final Map<String, SeatRef> bindings = new ConcurrentHashMap<>();

    private final PokerPublisher publisher;
    private final ResultRecorder recorder;
    private final LongSupplier clock;
    private final Supplier<List<PokerCard>> decks;
    private final IntUnaryOperator random;
    private final Timing timing;
    private final SecureRandom codeRandom = new SecureRandom();

    private final SlidingWindow createPerUser = new SlidingWindow(5, 10 * 60_000L);
    private final SlidingWindow createPerIp = new SlidingWindow(20, 10 * 60_000L);
    private final SlidingWindow lookupPerIp = new SlidingWindow(60, 60_000L);

    private ScheduledExecutorService scheduler;

    @Autowired
    public PokerTableService(PokerPublisher publisher, ResultRecorder recorder) {
        this(publisher, recorder, System::currentTimeMillis, Deck::shuffled, Deck::secureInt, Timing.defaults());
    }

    /** Për teste: orë, dek dhe afate të kontrolluara; skeduluesi nuk niset vetë */
    PokerTableService(PokerPublisher publisher, ResultRecorder recorder, LongSupplier clock,
                      Supplier<List<PokerCard>> decks, IntUnaryOperator random, Timing timing) {
        this.publisher = publisher;
        this.recorder = recorder;
        this.clock = clock;
        this.decks = decks;
        this.random = random;
        this.timing = timing;
    }

    @PostConstruct
    void start() {
        scheduler = Executors.newSingleThreadScheduledExecutor(runnable -> {
            Thread thread = new Thread(runnable, "poker-tables");
            thread.setDaemon(true);
            return thread;
        });
        scheduler.scheduleWithFixedDelay(this::tickAll, 250, 250, TimeUnit.MILLISECONDS);
    }

    @PreDestroy
    void stop() {
        if (scheduler != null) scheduler.shutdownNow();
    }

    /** Ecën kohën në çdo tavolinë; një gabim te njëra s'duhet të ndalojë të tjerat */
    void tickAll() {
        for (OnlineTable table : tables.values()) {
            try {
                table.tick();
            } catch (RuntimeException e) {
                LOG.error("Tavolina {} dështoi në tick", table.code(), e);
                table.close("error");
            }
        }
        long now = clock.getAsLong();
        createPerUser.sweep(now);
        createPerIp.sweep(now);
        lookupPerIp.sweep(now);
    }

    // --------------------------------------------------------------------- REST

    public Joined create(long userId, String username, TableSettings settings, String ip) {
        long now = clock.getAsLong();
        if (!createPerUser.allow("u" + userId, now) || !createPerIp.allow(ip, now)) {
            throw PokerRequestException.tooMany("You are creating tables too fast. Try again in a few minutes.");
        }
        long open = tables.values().stream().filter(t -> !t.isClosed() && Long.valueOf(userId).equals(t.ownerUserId())).count();
        if (open >= MAX_OPEN_TABLES_PER_USER) {
            throw PokerRequestException.conflict("too_many_tables", "You already have " + MAX_OPEN_TABLES_PER_USER + " open tables.");
        }
        if (tables.size() >= MAX_TABLES) {
            throw PokerRequestException.conflict("busy", "The server is full right now. Try again later.");
        }

        String code = newCode();
        OnlineTable table = new OnlineTable(code, settings, userId, clock, decks, random, publisher, recorder, timing,
                new OnlineTable.Listener() {
                    @Override
                    public void memberRemoved(String secret, String principal) {
                        secrets.remove(secret);
                        if (principal != null) bindings.remove(principal);
                    }

                    @Override
                    public void closed() {
                        tables.remove(code);
                    }
                });
        tables.put(code, table);
        return register(code, table.join(username, userId, null));
    }

    private String newCode() {
        while (true) {
            StringBuilder code = new StringBuilder(CODE_LENGTH);
            for (int i = 0; i < CODE_LENGTH; i++) code.append(CODE_ALPHABET.charAt(codeRandom.nextInt(CODE_ALPHABET.length())));
            if (!tables.containsKey(code.toString())) return code.toString();
        }
    }

    public Map<String, Object> info(String code, String ip) {
        return find(code, ip).publicInfo();
    }

    public Joined join(String code, String nickname, Long userId, Integer slot, String ip) {
        OnlineTable table = find(code, ip);
        return register(table.code(), table.join(nickname, userId, slot));
    }

    private Joined register(String code, OnlineTable.JoinResult result) {
        secrets.put(result.secret(), new SeatRef(code, result.playerId()));
        return new Joined(code, result.playerId(), result.secret());
    }

    private OnlineTable find(String code, String ip) {
        if (!lookupPerIp.allow(ip, clock.getAsLong())) {
            throw PokerRequestException.tooMany("Too many requests. Slow down.");
        }
        String normalized = code == null ? "" : code.trim().toUpperCase();
        OnlineTable table = CODE_FORMAT.matcher(normalized).matches() ? tables.get(normalized) : null;
        if (table == null || table.isClosed()) throw PokerRequestException.notFound("No table with that code.");
        return table;
    }

    // ---------------------------------------------------------------- WebSocket

    /** Thirret kur një lidhje bën CONNECT me sekretin e ulëses; hedh nëse sekreti s'vlen */
    public void bind(String secret, String principal) {
        SeatRef ref = secrets.get(secret);
        OnlineTable table = ref == null ? null : tables.get(ref.code());
        if (table == null) throw PokerRequestException.notFound("This seat is no longer available.");
        String previous = table.bind(ref.playerId(), principal);
        if (previous != null && !previous.equals(principal)) bindings.remove(previous);
        bindings.put(principal, ref);
    }

    /** A është kjo lidhje e lidhur me një ulëse (pas një CONNECT të vlefshëm)? */
    public boolean isBound(String principal) {
        return bindings.containsKey(principal);
    }

    public void unbind(String principal) {
        SeatRef ref = bindings.remove(principal);
        if (ref == null) return;
        OnlineTable table = tables.get(ref.code());
        if (table != null) table.unbind(principal);
    }

    /** Identiteti vjen vetëm nga lidhja e lidhur me sekret; asgjë në mesazh s'e zëvendëson */
    public void command(String principal, String payload) {
        SeatRef ref = bindings.get(principal);
        OnlineTable table = ref == null ? null : tables.get(ref.code());
        if (table == null) {
            publisher.send(principal, Json.write(new ErrorMessage("error", "not_bound", "This connection has no seat.", 0)));
            return;
        }
        table.command(ref.playerId(), principal, payload);
    }

    // ----------------------------------------------------------------- për teste

    OnlineTable table(String code) {
        return tables.get(code);
    }

    int tableCount() {
        return tables.size();
    }

    int secretCount() {
        return secrets.size();
    }
}
