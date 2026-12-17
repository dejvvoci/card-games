package com.pesekatesh.minesweeper;

import com.pesekatesh.user.User;
import jakarta.persistence.*;

import java.time.Instant;

/** Një lojë Minesweeper e fituar nga një përdorues (vetëm nivelet me kohë më të mira, jo Custom) */
@Entity
@Table(name = "minesweeper_result")
public class MinesweeperResult {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(optional = false)
    private User user;

    /** Id-ja e lojës nga klienti: e njëjta fitore e dërguar dy herë ruhet vetëm një herë */
    @Column(nullable = false, unique = true, length = 64)
    private String clientId;

    /** "beginner" | "intermediate" | "expert" (String, pa CHECK constraint enum-i; "level" vetë është fjalë çelës në SQL) */
    @Column(name = "level_name", nullable = false, length = 16)
    private String level;

    @Column(nullable = false)
    private long timeMs;

    @Column(nullable = false)
    private Instant completedAt = Instant.now();

    protected MinesweeperResult() {}

    public MinesweeperResult(User user, String clientId, String level, long timeMs) {
        this.user = user;
        this.clientId = clientId;
        this.level = level;
        this.timeMs = timeMs;
    }

    public long getTimeMs() { return timeMs; }
}
