package com.pesekatesh.poker.engine;

import com.pesekatesh.poker.engine.PokerTypes.Action;
import com.pesekatesh.poker.engine.PokerTypes.ActionType;
import com.pesekatesh.poker.engine.PokerTypes.AmountRange;
import com.pesekatesh.poker.engine.PokerTypes.HandResult;
import com.pesekatesh.poker.engine.PokerTypes.LogEntry;
import com.pesekatesh.poker.engine.PokerTypes.PokerCard;
import com.pesekatesh.poker.engine.PokerTypes.Pot;
import com.pesekatesh.poker.engine.PokerTypes.PotResult;
import com.pesekatesh.poker.engine.PokerTypes.PublicPlayer;
import com.pesekatesh.poker.engine.PokerTypes.PublicState;
import com.pesekatesh.poker.engine.PokerTypes.Seat;
import com.pesekatesh.poker.engine.PokerTypes.ShownHand;
import com.pesekatesh.poker.engine.PokerTypes.Street;
import com.pesekatesh.poker.engine.PokerTypes.TableConfig;
import com.pesekatesh.poker.engine.PokerTypes.ValidActions;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.IntPredicate;

/**
 * Rrjedha e një tavoline Texas Hold'em No-Limit; port i table.ts.
 *
 * startHand → PREFLOP → apply… → (toAct = null) → advance → FLOP → … → RIVER → advance →
 * SHOWDOWN → advance → HAND_END. Kur mbetet vetëm një lojtar, dora shkon drejt te HAND_END.
 *
 * Klasa është e ndryshueshme dhe NUK është thread-safe: thirrësi e mbyll me lock. Çdo metodë që
 * hedh përjashtim e bën para se të ndryshojë gjendjen, kështu një veprim i refuzuar s'lë gjurmë.
 * Dallimi nga motori TypeScript: loja mbaron vetëm kur mbetet një lojtar me çipa (online s'ka
 * "lojtar njerëzor" që e mbyll ndeshjen kur eliminohet).
 */
public final class PokerTable {

    public static final int MIN_PLAYERS = 2;
    public static final int MAX_PLAYERS = 6;

    private static final class Player {
        final String id;
        final String name;
        final boolean isHuman;
        int stack;
        List<PokerCard> holeCards = new ArrayList<>();
        int bet;
        int committed;
        boolean folded;
        Integer actedAtBet;

        Player(Seat seat, int stack) {
            this.id = seat.id();
            this.name = seat.name();
            this.isHuman = seat.isHuman();
            this.stack = stack;
        }

        boolean inHand() { return !holeCards.isEmpty(); }
        boolean isLive() { return inHand() && !folded; }
        boolean canAct() { return isLive() && stack > 0; }
    }

    private final List<Player> players = new ArrayList<>();
    private final int startingStack;
    private int smallBlind;
    private int bigBlind;
    private int handNumber;
    private int button;
    private int smallBlindSeat = -1;
    private int bigBlindSeat = -1;
    private Street street = Street.HAND_END;
    private final List<PokerCard> board = new ArrayList<>();
    private final List<PokerCard> deck = new ArrayList<>();
    private Integer toAct;
    private int currentBet;
    private int minRaise;
    private HandResult result;
    private List<LogEntry> log = new ArrayList<>();
    /** Lojtarët që zgjodhën "Show" pas një fold-win */
    private final Set<String> shown = new HashSet<>();

    public PokerTable(List<Seat> seats, TableConfig config, int firstButton) {
        if (seats.size() < MIN_PLAYERS || seats.size() > MAX_PLAYERS) {
            throw new IllegalArgumentException("Tavolina ka nga " + MIN_PLAYERS + " deri në " + MAX_PLAYERS + " lojtarë.");
        }
        if (seats.stream().map(Seat::id).distinct().count() != seats.size()) {
            throw new IllegalArgumentException("Çdo lojtar duhet të ketë id të vetën.");
        }
        if (config.smallBlind() <= 0 || config.bigBlind() <= 0 || config.startingStack() <= 0) {
            throw new IllegalArgumentException("Blinds dhe stack-u duhet të jenë numra të plotë pozitivë.");
        }
        if (config.smallBlind() > config.bigBlind()) {
            throw new IllegalArgumentException("Small blind s'mund të jetë më i madh se big blind.");
        }
        this.startingStack = config.startingStack();
        this.smallBlind = config.smallBlind();
        this.bigBlind = config.bigBlind();
        for (Seat seat : seats) players.add(new Player(seat, startingStack));
        this.button = firstButton - 1;
        this.minRaise = bigBlind;
    }

    // ---------------------------------------------------------------- pyetje

    public Street street() { return street; }
    public int handNumber() { return handNumber; }
    public HandResult result() { return result; }
    public int playerCount() { return players.size(); }
    public TableConfig config() { return new TableConfig(smallBlind, bigBlind, startingStack); }

    /** Vetëm për teste: stack të ndryshëm nga fillestari para dorës së parë */
    void setStack(int seat, int stack) {
        players.get(seat).stack = stack;
    }

    /** Id-ja e lojtarit që ka radhën, ose null */
    public String actorId() { return toAct == null ? null : players.get(toAct).id; }

    public boolean roundClosed() { return toAct == null && street != Street.HAND_END; }

    public int stackOf(String playerId) { return find(playerId).stack; }

    public boolean isLive(String playerId) { return find(playerId).isLive(); }

    public boolean inHand(String playerId) { return find(playerId).inHand(); }

    /** Loja mbaron kur mbetet më pak se dy lojtarë me çipa */
    public boolean isGameOver() {
        if (street != Street.HAND_END) return false;
        return players.stream().filter(p -> p.stack > 0).count() < MIN_PLAYERS;
    }

    /** Lojtari me çipa kur loja ka mbaruar */
    public String championId() {
        return players.stream().filter(p -> p.stack > 0).map(p -> p.id).findFirst().orElse(null);
    }

    private Player find(String playerId) {
        for (Player p : players) {
            if (p.id.equals(playerId)) return p;
        }
        throw new IllegalArgumentException("Lojtar i panjohur.");
    }

    // ------------------------------------------------------------- ndryshime jashtë rregullave të dorës

    /** Blinds e reja për dorën tjetër ("Blinds Up"); lejohet vetëm mes duarve */
    public void setBlinds(int smallBlind, int bigBlind) {
        if (street != Street.HAND_END) throw new IllegalStateException("Blinds ndryshojnë vetëm mes duarve.");
        if (smallBlind <= 0 || bigBlind < smallBlind) throw new IllegalArgumentException("Blinds të pavlefshme.");
        this.smallBlind = smallBlind;
        this.bigBlind = bigBlind;
        this.minRaise = bigBlind;
    }

    /** Lojtari që largohet: çipat e tij hiqen nga loja (e lejuar vetëm mes duarve) */
    public void removeChips(String playerId) {
        if (street != Street.HAND_END) throw new IllegalStateException("Çipat hiqen vetëm mes duarve.");
        find(playerId).stack = 0;
    }

    /** "Show" pas një fold-win: fituesi e hap vullnetarisht dorën e tij */
    public boolean canShow(String playerId) {
        if (street != Street.HAND_END || result == null || result.showdown()) return false;
        Player p = find(playerId);
        return p.isLive() && !shown.contains(playerId);
    }

    public void show(String playerId) {
        if (!canShow(playerId)) throw new IllegalStateException("Show s'është i lejuar.");
        shown.add(playerId);
    }

    // ------------------------------------------------------------------ dora

    private Integer nextSeat(int from, IntPredicate matches) {
        int n = players.size();
        for (int i = 1; i <= n; i++) {
            int seat = (from + i + n) % n;
            if (matches.test(seat)) return seat;
        }
        return null;
    }

    private boolean hasChips(int seat) { return players.get(seat).stack > 0; }

    public void startHand(List<PokerCard> newDeck) {
        if (street != Street.HAND_END) throw new IllegalStateException("Dora aktuale s'ka mbaruar ende.");
        if (isGameOver()) throw new IllegalStateException("Loja ka mbaruar.");
        if (newDeck.size() < players.size() * 2 + 5) throw new IllegalArgumentException("Deku është shumë i shkurtër.");

        deck.clear();
        deck.addAll(newDeck);
        handNumber++;
        board.clear();
        result = null;
        log = new ArrayList<>();
        shown.clear();
        for (Player p : players) {
            p.holeCards = new ArrayList<>();
            p.bet = 0;
            p.committed = 0;
            p.folded = false;
            p.actedAtBet = null;
        }

        // butoni kalon te lojtari tjetër që ka ende çipa
        button = nextSeat(button, this::hasChips);
        boolean headsUp = players.stream().filter(p -> p.stack > 0).count() == 2;
        smallBlindSeat = headsUp ? button : nextSeat(button, this::hasChips);
        bigBlindSeat = nextSeat(smallBlindSeat, this::hasChips);

        // dy raunde me nga një letër, duke nisur majtas butonit
        List<Integer> order = new ArrayList<>();
        for (int i = 1; i <= players.size(); i++) {
            int seat = (button + i) % players.size();
            if (hasChips(seat)) order.add(seat);
        }
        for (int round = 0; round < 2; round++) {
            for (int seat : order) players.get(seat).holeCards.add(deck.remove(0));
        }

        postBlind(smallBlindSeat, smallBlind, "small");
        postBlind(bigBlindSeat, bigBlind, "big");

        street = Street.PREFLOP;
        // edhe kur big blind-i s'ka çipa të mjaftueshëm, të tjerët duhet ta barazojnë të plotin
        currentBet = bigBlind;
        minRaise = bigBlind;
        toAct = nextSeat(bigBlindSeat, this::needsAction);
        if (toAct == null) returnUncalledBet();
    }

    private int pay(Player player, int amount) {
        int paid = Math.min(amount, player.stack);
        player.stack -= paid;
        player.bet += paid;
        player.committed += paid;
        return paid;
    }

    private void postBlind(int seat, int amount, String blind) {
        Player player = players.get(seat);
        log.add(LogEntry.blind(player.id, pay(player, amount), blind));
    }

    /** Sa duhet të shtojë ky lojtar për të qëndruar në dorë */
    private int toCall(int seat) {
        List<Player> others = new ArrayList<>();
        for (int i = 0; i < players.size(); i++) {
            if (i != seat && players.get(i).isLive()) others.add(players.get(i));
        }
        // kur të gjithë të tjerët janë all-in, mjafton të barazohet all-in-i më i madh
        int target = currentBet;
        if (others.stream().noneMatch(Player::canAct)) {
            target = others.stream().mapToInt(p -> p.bet).max().orElse(0);
            target = Math.max(0, target);
        }
        return Math.max(0, target - players.get(seat).bet);
    }

    private boolean anotherCanAct(int seat) {
        for (int i = 0; i < players.size(); i++) {
            if (i != seat && players.get(i).canAct()) return true;
        }
        return false;
    }

    private boolean needsAction(int seat) {
        Player player = players.get(seat);
        if (!player.canAct()) return false;
        if (toCall(seat) > 0) return true;
        return player.actedAtBet == null && anotherCanAct(seat);
    }

    public ValidActions validActions(String playerId) {
        if (toAct == null || !players.get(toAct).id.equals(playerId)) return null;

        int seat = toAct;
        Player player = players.get(seat);
        int owed = toCall(seat);
        // pas një all-in-i më të vogël se raise-i i plotë, kush ka vepruar tashmë s'mund të rrisë sërish
        boolean reopened = player.actedAtBet == null || currentBet - player.actedAtBet >= minRaise;
        boolean canRaise = anotherCanAct(seat) && reopened && player.stack > owed;
        int max = player.bet + player.stack;
        boolean opening = currentBet == 0;

        return new ValidActions(
                true,
                owed == 0,
                owed > 0 ? Math.min(owed, player.stack) : null,
                canRaise && opening ? new AmountRange(Math.min(bigBlind, max), max) : null,
                canRaise && !opening ? new AmountRange(Math.min(currentBet + minRaise, max), max) : null,
                canRaise || player.stack <= owed ? player.stack : null);
    }

    private void raiseTo(int total) {
        int size = total - currentBet;
        if (size >= minRaise) minRaise = size;
        currentBet = total;
    }

    /** Zbaton veprimin e lojtarit që ka radhën; hedh përjashtim (pa ndryshuar asgjë) kur s'lejohet */
    public void apply(String playerId, Action action) {
        ValidActions valid = validActions(playerId);
        if (valid == null) throw new IllegalStateException("Nuk është radha e këtij lojtari.");
        if (action == null || action.type() == null) throw new IllegalArgumentException("Veprim i pavlefshëm.");

        int seat = toAct;
        Player player = players.get(seat);

        // të gjitha kontrollet para çdo ndryshimi
        int amount = 0;
        switch (action.type()) {
            case FOLD -> { }
            case CHECK -> {
                if (!valid.check()) throw invalid(action);
            }
            case CALL -> {
                if (valid.call() == null) throw invalid(action);
            }
            case BET, RAISE -> {
                AmountRange range = action.type() == ActionType.BET ? valid.bet() : valid.raise();
                if (range == null || action.amount() == null) throw invalid(action);
                amount = action.amount();
                if (amount < range.min() || amount > range.max()) throw invalid(action);
            }
            case ALL_IN -> {
                if (valid.allIn() == null) throw invalid(action);
            }
        }

        int paid = 0;
        switch (action.type()) {
            case FOLD -> player.folded = true;
            case CHECK -> { }
            case CALL -> paid = pay(player, valid.call());
            case BET, RAISE -> {
                pay(player, amount - player.bet);
                raiseTo(player.bet);
            }
            case ALL_IN -> {
                paid = pay(player, valid.allIn());
                if (player.bet > currentBet) raiseTo(player.bet);
            }
        }

        player.actedAtBet = currentBet;
        int logged = switch (action.type()) {
            case FOLD, CHECK -> 0;
            case CALL -> paid;
            case BET, RAISE, ALL_IN -> player.bet;
        };
        log.add(LogEntry.action(playerId, action.type(), logged, player.stack == 0));

        if (players.stream().filter(Player::isLive).count() == 1) {
            returnUncalledBet();
            finishHand(false);
            return;
        }
        toAct = nextSeat(seat, this::needsAction);
        if (toAct == null) returnUncalledBet();
    }

    private static IllegalArgumentException invalid(Action action) {
        return new IllegalArgumentException("Veprim i pavlefshëm: " + action);
    }

    /** Pjesa e bastit më të lartë që s'e barazoi askush i kthehet vënësit */
    private void returnUncalledBet() {
        List<Player> sorted = new ArrayList<>(players);
        sorted.sort(Comparator.comparingInt((Player p) -> p.bet).reversed());
        Player top = sorted.get(0);
        Player second = sorted.get(1);
        int excess = top.bet - second.bet;
        if (excess <= 0) return;
        top.bet -= excess;
        top.committed -= excess;
        top.stack += excess;
        log.add(LogEntry.returned(top.id, excess));
    }

    private void deal(Street newStreet, int count) {
        List<PokerCard> cards = new ArrayList<>(deck.subList(0, count));
        deck.subList(0, count).clear();
        board.addAll(cards);
        street = newStreet;
        log.add(LogEntry.street(newStreet, List.copyOf(cards)));
    }

    /** Kalon te faza tjetër pasi raundi i basteve është mbyllur */
    public void advance() {
        if (toAct != null || street == Street.HAND_END) {
            throw new IllegalStateException("Raundi i basteve s'është mbyllur.");
        }
        for (Player p : players) {
            p.bet = 0;
            p.actedAtBet = null;
        }
        currentBet = 0;
        minRaise = bigBlind;

        switch (street) {
            case PREFLOP -> deal(Street.FLOP, 3);
            case FLOP -> deal(Street.TURN, 1);
            case TURN -> deal(Street.RIVER, 1);
            case RIVER -> {
                street = Street.SHOWDOWN;
                return;
            }
            default -> {
                finishHand(true);
                return;
            }
        }
        toAct = nextSeat(button, this::needsAction);
    }

    private void finishHand(boolean showdown) {
        List<Pots.Contribution> contributions = new ArrayList<>();
        for (Player p : players) contributions.add(new Pots.Contribution(p.id, p.committed, !p.isLive()));
        List<Pot> pots = Pots.buildPots(contributions);

        Map<String, ShownHand> hands = new LinkedHashMap<>();
        Map<String, Integer> scores = new LinkedHashMap<>();
        if (showdown) {
            for (Player p : players) {
                if (!p.isLive()) continue;
                List<PokerCard> seven = new ArrayList<>(p.holeCards);
                seven.addAll(board);
                Evaluator.Hand hand = Evaluator.evaluate(seven);
                scores.put(p.id, hand.score());
                hands.put(p.id, new ShownHand(hand.category(), hand.cards()));
            }
        }

        // radha majtas butonit vendos kujt i shkon çipi tek
        int n = players.size();
        List<Player> fromButton = new ArrayList<>();
        for (int i = 0; i < n; i++) fromButton.add(players.get((button + 1 + i) % n));

        List<PotResult> results = new ArrayList<>();
        for (int index = 0; index < pots.size(); index++) {
            Pot pot = pots.get(index);
            List<String> contenders = new ArrayList<>();
            for (Player p : fromButton) {
                if (pot.eligible().contains(p.id)) contenders.add(p.id);
            }
            int best = Integer.MIN_VALUE;
            for (String id : contenders) best = Math.max(best, scores.getOrDefault(id, 0));
            List<String> winners = new ArrayList<>();
            for (String id : contenders) {
                if (scores.getOrDefault(id, 0) == best) winners.add(id);
            }
            Map<String, Integer> shares = Pots.splitPot(pot.amount(), winners);
            for (Player p : players) {
                Integer share = shares.get(p.id);
                if (share == null || share == 0) continue;
                p.stack += share;
                log.add(LogEntry.win(p.id, share, index));
            }
            results.add(new PotResult(pot.amount(), pot.eligible(), winners, shares));
        }

        for (Player p : players) p.bet = 0;
        result = new HandResult(showdown, results, hands);
        street = Street.HAND_END;
        toAct = null;
    }

    // ------------------------------------------------------------- pamja publike

    /** Gjithçka që lojtari `viewerId` ka të drejtë të dijë: asnjë letër e fshehur, asnjë dek */
    public PublicState publicState(String viewerId) {
        boolean revealed = street == Street.SHOWDOWN || (result != null && result.showdown());

        List<Pot> pots;
        if (result != null) {
            pots = result.pots().stream().map(p -> new Pot(p.amount(), List.copyOf(p.eligible()))).toList();
        } else {
            List<Pots.Contribution> contributions = new ArrayList<>();
            for (Player p : players) contributions.add(new Pots.Contribution(p.id, p.committed - p.bet, !p.isLive()));
            pots = Pots.buildPots(contributions);
        }

        List<PublicPlayer> view = new ArrayList<>();
        for (Player p : players) {
            boolean showCards = p.inHand()
                    && (p.id.equals(viewerId) || (revealed && !p.folded) || (shown.contains(p.id) && !p.folded));
            view.add(new PublicPlayer(p.id, p.name, p.isHuman, p.stack, p.bet, p.committed, p.folded,
                    p.isLive() && p.stack == 0, p.inHand(), showCards ? List.copyOf(p.holeCards) : null));
        }

        return new PublicState(viewerId, config(), List.copyOf(view), handNumber, button, smallBlindSeat,
                bigBlindSeat, street, List.copyOf(board), toAct, currentBet, minRaise, pots, result,
                List.copyOf(log));
    }
}
