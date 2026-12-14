package com.pesekatesh.friend;

import com.pesekatesh.user.User;
import jakarta.persistence.*;

import java.time.Instant;

/** Miqësia mes dy përdoruesve: kërkesë në pritje derisa marrësi ta pranojë */
@Entity
@Table(name = "friendship")
public class Friendship {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(optional = false)
    private User requester;

    @ManyToOne(optional = false)
    private User addressee;

    /** Çifti pa marrë parasysh drejtimin: baza s'lejon dy rreshta për të njëjtët dy njerëz */
    @Column(nullable = false, unique = true, length = 41)
    private String pairKey;

    @Column(nullable = false)
    private boolean accepted;

    @Column(nullable = false)
    private Instant createdAt = Instant.now();

    protected Friendship() {}

    public Friendship(User requester, User addressee) {
        this.requester = requester;
        this.addressee = addressee;
        this.pairKey = pairKey(requester, addressee);
    }

    public static String pairKey(User a, User b) {
        return Math.min(a.getId(), b.getId()) + ":" + Math.max(a.getId(), b.getId());
    }

    public void accept() { this.accepted = true; }

    public boolean involves(User user) {
        return requester.getId().equals(user.getId()) || addressee.getId().equals(user.getId());
    }

    /** Pala tjetër, parë nga ky përdorues */
    public User other(User user) {
        return requester.getId().equals(user.getId()) ? addressee : requester;
    }

    public Long getId() { return id; }
    public User getRequester() { return requester; }
    public User getAddressee() { return addressee; }
    public boolean isAccepted() { return accepted; }
}
