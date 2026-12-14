package com.pesekatesh.sudoku;

import com.pesekatesh.user.User;
import jakarta.persistence.*;

import java.time.Instant;

/** Një enigmë Sudoku e zgjidhur nga një përdorues */
@Entity
@Table(name = "sudoku_result")
public class SudokuResult {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(optional = false)
    private User user;

    /** Id-ja e lojës nga klienti: e njëjta fitore e dërguar dy herë ruhet vetëm një herë */
    @Column(nullable = false, unique = true, length = 64)
    private String clientId;

    /** "easy" | "medium" | "hard" (String, pa CHECK constraint enum-i) */
    @Column(nullable = false, length = 10)
    private String difficulty;

    @Column(nullable = false)
    private long timeMs;

    /** Kolonë e vjetër: gabimet s'numërohen më. Mbetet se në bazën ekzistuese është NOT NULL. */
    @Column(nullable = false)
    private int mistakes = 0;

    @Column(nullable = false)
    private int hints;

    @Column(nullable = false)
    private Instant completedAt = Instant.now();

    protected SudokuResult() {}

    public SudokuResult(User user, String clientId, String difficulty, long timeMs, int hints) {
        this.user = user;
        this.clientId = clientId;
        this.difficulty = difficulty;
        this.timeMs = timeMs;
        this.hints = hints;
    }

    public long getTimeMs() { return timeMs; }
}
