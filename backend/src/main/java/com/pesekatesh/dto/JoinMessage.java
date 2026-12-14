package com.pesekatesh.dto;

public class JoinMessage {
    private String playerId;
    private String username;
    private boolean soloVsBots; // true = Solo Mode (plotëso me bot menjëherë)
    /** false = Shtatat vetëm si raund vendimtar në fund; null = s'ka zgjedhur (erdhi nga linku i ftesës) */
    private Boolean shtatatEveryRound;

    /** Token i llogarisë (opsional) — nëse lojtari është i loguar, lidh Player-in me User-in për historikun e statistikave */
    private String authToken;

    public String getPlayerId() { return playerId; }
    public void setPlayerId(String playerId) { this.playerId = playerId; }
    public String getUsername() { return username; }
    public void setUsername(String username) { this.username = username; }
    public boolean isSoloVsBots() { return soloVsBots; }
    public void setSoloVsBots(boolean soloVsBots) { this.soloVsBots = soloVsBots; }
    public Boolean getShtatatEveryRound() { return shtatatEveryRound; }
    public void setShtatatEveryRound(Boolean shtatatEveryRound) { this.shtatatEveryRound = shtatatEveryRound; }
    public String getAuthToken() { return authToken; }
    public void setAuthToken(String authToken) { this.authToken = authToken; }
}
