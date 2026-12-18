package com.pesekatesh.poker.online;

import com.pesekatesh.poker.engine.PokerTypes.PublicState;
import com.pesekatesh.poker.engine.PokerTypes.TableConfig;
import com.pesekatesh.poker.engine.PokerTypes.ValidActions;

import java.util.List;

/**
 * Mesazhet që serveri u dërgon klientëve. Çdo lojtar merr VETËM pamjen e vet: `game` vjen nga
 * PokerTable.publicState(viewer), pra letrat e fshehura të të tjerëve s'ekzistojnë fare te mesazhi.
 */
public final class OnlineMessages {

    private OnlineMessages() {}

    public record RosterEntry(String id, String nickname, int slot, boolean host, boolean ready,
                              boolean connected, boolean sittingOut, boolean leaving, boolean account,
                              long timeBankMs) {}

    public record TableInfo(String code, TableSettings settings, TableConfig blinds, String hostId,
                            String youId, Integer blindsUpAfterHand) {}

    /** Kohët janë relative me çastin e dërgimit; klienti numëron mbrapsht me orën e vet */
    public record Turn(String playerId, long remainingMs, long baseRemainingMs, long timeBankMs) {}

    /**
     * Gjendja e plotë: dërgohet pas çdo ndryshimi dhe pas "sync". `seq` rritet çdo herë (klienti
     * injoron çdo gjë më të vjetër); `version` është versioni i dorës që duhet të kthejë çdo veprim.
     */
    public record Snapshot(String type, long seq, int version, String phase, TableInfo table,
                           List<RosterEntry> players, PublicState game, Turn turn, ValidActions actions,
                           boolean canShow, Long nextHandInMs, String winnerId) {}

    public record ErrorMessage(String type, String code, String message, int version) {}

    public record Closed(String type, String reason) {}
}
