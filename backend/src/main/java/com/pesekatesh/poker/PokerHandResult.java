package com.pesekatesh.poker;

import com.pesekatesh.user.User;
import jakarta.persistence.*;

import java.time.Instant;

/** Një dorë Poker e luajtur nga një përdorues (kundër bot-eve, me çipa virtualë) */
@Entity
@Table(name = "poker_hand_result")
public class PokerHandResult {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(optional = false)
    private User user;

    /** Id-ja e dorës nga klienti: e njëjta dorë e dërguar dy herë ruhet vetëm një herë */
    @Column(nullable = false, unique = true, length = 64)
    private String clientId;

    /** Çipat e fituara nga pot-et; 0 kur dora s'u fitua */
    @Column(nullable = false)
    private long potWon;

    @Column(nullable = false)
    private Instant playedAt = Instant.now();

    protected PokerHandResult() {}

    public PokerHandResult(User user, String clientId, long potWon) {
        this.user = user;
        this.clientId = clientId;
        this.potWon = potWon;
    }

    public long getPotWon() { return potWon; }
}
