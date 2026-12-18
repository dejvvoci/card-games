package com.pesekatesh.poker.online;

import com.pesekatesh.poker.PokerHandResult;
import com.pesekatesh.poker.PokerHandResultRepository;
import com.pesekatesh.user.UserRepository;
import jakarta.annotation.PreDestroy;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Rezultatet online hyjnë në të njëjtat statistika me lojën kundër bot-eve. Shkrimi bëhet në një
 * thread tjetër, që një bazë e ngadaltë të mos e ngadalësojë kurrë tavolinën.
 */
@Component
public class DbResultRecorder implements ResultRecorder {

    private static final Logger LOG = LoggerFactory.getLogger(DbResultRecorder.class);
    /** Njësoj si PokerController: tavolina ka të shumtën 6 lojtarë me 1 000 000 çipa */
    private static final long MAX_POT = 6_000_000L;

    private final PokerHandResultRepository results;
    private final UserRepository users;
    private final ExecutorService writer = Executors.newSingleThreadExecutor(runnable -> {
        Thread thread = new Thread(runnable, "poker-results");
        thread.setDaemon(true);
        return thread;
    });

    public DbResultRecorder(PokerHandResultRepository results, UserRepository users) {
        this.results = results;
        this.users = users;
    }

    @Override
    public void record(long userId, String clientId, long potWon) {
        long pot = Math.max(0, Math.min(potWon, MAX_POT));
        writer.execute(() -> {
            try {
                if (results.existsByClientId(clientId)) return;
                users.findById(userId).ifPresent(user -> results.save(new PokerHandResult(user, clientId, pot)));
            } catch (RuntimeException e) {
                LOG.warn("Rezultati online {} s'u ruajt", clientId, e);
            }
        });
    }

    @PreDestroy
    void stop() {
        writer.shutdown();
    }
}
