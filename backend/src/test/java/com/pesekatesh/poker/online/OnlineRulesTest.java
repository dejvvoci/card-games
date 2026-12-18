package com.pesekatesh.poker.online;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.pesekatesh.poker.online.Harness.Player;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** Rregullat e serverit: refuzime, kohëmatësi, shkëputje, side pot, largim, statistika, skadim. */
class OnlineRulesTest {

    /** Dora 1: Host (button, UTG) AA, Ana KQ, Beni 7-2; board pa asnjë ndihmë për ta */
    private static final String HAND_ONE = "Kc 7h As Qc 2d Ad 9s 8d 4c Jh 3d";

    private static String codeOf(JsonNode message) {
        return message.get("table").get("code").asText();
    }

    private static Harness threePlayers(String... decks) {
        Harness h = new Harness(1).script(decks);
        h.host(Harness.settings(1000, 5, 10, 3));
        h.guest("Ana");
        h.guest("Beni");
        h.startGame();
        return h;
    }

    // ----------------------------------------------------- refuzimi i veprimeve

    @Test
    void outOfTurnDuplicateAndStaleActionsAreRejectedAndChangeNothing() {
        Harness h = threePlayers(HAND_ONE);
        Player host = h.players.get(0);
        Player ana = h.players.get(1);
        assertThat(h.actor()).isSameAs(host);

        // jashtë radhe
        int version = h.snapshot(ana).get("version").asInt();
        String before = h.snapshot(host).get("game").toString();
        h.send(ana, "{\"type\":\"action\",\"version\":" + version + ",\"action\":{\"type\":\"call\"}}");
        assertThat(h.lastError(ana).get("code").asText()).isEqualTo("not_your_turn");
        assertThat(h.snapshot(host).get("game").toString()).isEqualTo(before);

        // veprimi i vërtetë zbatohet një herë
        String call = "{\"type\":\"action\",\"version\":" + version + ",\"action\":{\"type\":\"call\"}}";
        h.send(host, call);
        assertThat(h.errorCount(host)).isZero();
        int after = h.table().version();
        assertThat(after).isGreaterThan(version);

        // i njëjti mesazh i përsëritur (dublikat) është i vjetër: refuzohet dhe s'ndryshon asgjë
        h.send(host, call);
        assertThat(h.lastError(host).get("code").asText()).isEqualTo("stale_version");
        assertThat(h.table().version()).isEqualTo(after);
        // dhe klienti merr menjëherë gjendjen e re
        assertThat(h.snapshot(host).get("version").asInt()).isEqualTo(after);

        // version i shpikur nga e ardhmja
        h.send(ana, "{\"type\":\"action\",\"version\":" + (after + 5) + ",\"action\":{\"type\":\"fold\"}}");
        assertThat(h.lastError(ana).get("code").asText()).isEqualTo("stale_version");
        assertThat(h.table().version()).isEqualTo(after);
    }

    @Test
    void invalidAmountsAndMalformedMessagesAreRejected() {
        Harness h = threePlayers(HAND_ONE);
        Player host = h.actor();
        int version = h.snapshot(host).get("version").asInt();
        String stateBefore = h.snapshot(host).get("game").toString();
        JsonNode raise = h.snapshot(host).get("actions").get("raise");
        int min = raise.get("min").asInt();
        int max = raise.get("max").asInt();

        List<String> bad = List.of(
                action(version, "{\"type\":\"raise\",\"amount\":" + (min - 1) + "}"),
                action(version, "{\"type\":\"raise\",\"amount\":" + (max + 1) + "}"),
                action(version, "{\"type\":\"raise\",\"amount\":-30}"),
                action(version, "{\"type\":\"raise\",\"amount\":0}"),
                action(version, "{\"type\":\"raise\",\"amount\":30.5}"),
                action(version, "{\"type\":\"raise\",\"amount\":\"30\"}"),
                action(version, "{\"type\":\"raise\",\"amount\":null}"),
                action(version, "{\"type\":\"raise\",\"amount\":99999999999}"),
                action(version, "{\"type\":\"raise\"}"),
                action(version, "{\"type\":\"bet\",\"amount\":30}"),        // bet s'lejohet kur ka bast
                action(version, "{\"type\":\"call\",\"amount\":10}"),       // call s'merr shumë
                action(version, "{\"type\":\"check\"}"),                     // check s'lejohet kur ka detyrim
                action(version, "{\"type\":\"teleport\"}"),
                action(version, "{\"type\":5}"),
                action(version, "\"fold\""),
                action(version, "[]"),
                "{\"type\":\"action\",\"action\":{\"type\":\"fold\"}}",      // pa version
                "{\"type\":\"action\",\"version\":\"" + version + "\",\"action\":{\"type\":\"fold\"}}",
                "{\"type\":\"action\",\"version\":" + version + ".0,\"action\":{\"type\":\"fold\"}}",
                "{\"type\":\"action\",\"version\":" + version + "}",
                "{\"type\":\"nuk-ekziston\"}",
                "{\"version\":1}",
                "[1,2,3]",
                "not json",
                "",
                "{\"type\":\"action\",\"type\":\"fold\"}",                    // çelës i dyfishtë
                "{\"type\":\"ping\",\"pad\":\"" + "x".repeat(3000) + "\"}");     // shumë i madh

        for (String message : bad) {
            int errorsBefore = h.errorCount(host);
            h.send(host, message);
            assertThat(h.errorCount(host)).as("duhej gabim për: " + abbreviate(message)).isEqualTo(errorsBefore + 1);
            assertThat(h.table().version()).as(abbreviate(message)).isEqualTo(version);
            assertThat(h.snapshot(host).get("game").toString()).as(abbreviate(message)).isEqualTo(stateBefore);
            // pas çdo gabimi, loja është ende e njëjtë dhe radha është ende e Host-it
            assertThat(h.actor()).isSameAs(host);
            // ndalo kufizuesin e shpejtësisë të ndërhyjë: koha kalon midis mesazheve
            h.now.addAndGet(1_000);
        }

        // vlerat në kufi pranohen
        h.send(host, action(version, "{\"type\":\"raise\",\"amount\":" + min + "}"));
        assertThat(h.table().version()).isGreaterThan(version);
    }

    private static String action(int version, String actionJson) {
        return "{\"type\":\"action\",\"version\":" + version + ",\"action\":" + actionJson + "}";
    }

    private static String abbreviate(String text) {
        return text.length() > 60 ? text.substring(0, 60) + "…" : text;
    }

    @Test
    void anActionCannotBeSentWhenNoHandIsInProgress() {
        Harness h = new Harness(1);
        Player host = h.host(Harness.settings(1000, 5, 10, 3));
        h.guest("Ana");
        h.connect(host);
        h.send(host, action(0, "{\"type\":\"fold\"}"));
        assertThat(h.lastError(host).get("code").asText()).isEqualTo("not_allowed");
    }

    @Test
    void floodingIsRateLimitedAndDoesNotTouchTheGame() {
        Harness h = threePlayers(HAND_ONE);
        Player ana = h.players.get(1);
        int version = h.table().version();
        for (int i = 0; i < 60; i++) {
            h.send(ana, action(version, "{\"type\":\"fold\"}"));
        }
        assertThat(h.table().version()).isEqualTo(version);
        assertThat(h.messagesTo(ana).stream().filter(m -> "rate_limited".equals(m.path("code").asText())).count()).isGreaterThan(20);
        // pas pak kohe ana mund prap të flasë
        h.advance(3_000);
        int errors = h.errorCount(ana);
        h.send(ana, "{\"type\":\"sync\"}");
        assertThat(h.errorCount(ana)).isEqualTo(errors);
    }

    // ------------------------------------------------------------- kohëmatësi

    @Test
    void whenTheTurnTimerRunsOutTheServerChecksIfItCanOtherwiseFolds() {
        // Host (UTG) duhet të përgjigjet ndaj big blind-it: s'ka check, pra fold
        Harness h = threePlayers(HAND_ONE);
        Player host = h.players.get(0);
        assertThat(h.actor()).isSameAs(host);
        assertThat(h.snapshot(host).get("actions").get("check").asBoolean()).isFalse();

        // afati bazë 30 s, pastaj time bank 60 s
        h.advance(29_000);
        assertThat(h.actor()).isSameAs(host);
        h.advance(2_000);
        assertThat(h.actor()).as("ende në time bank").isSameAs(host);
        h.send(host, "{\"type\":\"sync\"}");
        assertThat(h.snapshot(host).get("turn").get("baseRemainingMs").asLong()).isZero();
        assertThat(h.snapshot(host).get("turn").get("remainingMs").asLong()).isGreaterThan(50_000);
        h.advance(60_000);

        JsonNode game = h.snapshot(host).get("game");
        assertThat(game.get("players").get(0).get("folded").asBoolean()).isTrue();
        assertThat(h.snapshot(host).get("players").get(0).get("timeBankMs").asLong()).isZero();
    }

    @Test
    void whenCheckIsAllowedATimeoutChecksInsteadOfFolding() {
        // heads-up: Ana (BB) mund të bëjë check kur Host bën call
        Harness h = new Harness(1);
        Player host = h.host(Harness.settings(1000, 5, 10, 2));
        Player ana = h.guest("Ana");
        h.startGame();

        assertThat(h.actor()).isSameAs(host);               // dealer/SB vepron i pari
        h.act(host, "call", null);
        assertThat(h.actor()).isSameAs(ana);
        assertThat(h.snapshot(ana).get("actions").get("check").asBoolean()).isTrue();

        h.advance(30_000 + 60_000 + 100);
        h.advance(1_300);
        JsonNode game = h.snapshot(host).get("game");
        assertThat(game.get("players").get(1).get("folded").asBoolean()).as("Ana s'bën fold kur mund të bëjë check").isFalse();
        assertThat(game.get("street").asText()).isEqualTo("FLOP");
        assertThat(game.get("log").toString()).contains("\"action\":\"check\"");
    }

    @Test
    void timeBankIsOnlyUsedForTheTimeOverTheBaseTimer() {
        Harness h = new Harness(1);
        Player host = h.host(new TableSettings(1000, 5, 10, 2, 30, 20, 0));
        h.guest("Ana");
        h.startGame();
        h.advance(40_000);                                    // 10 s mbi afatin bazë
        h.act(host, "call", null);
        assertThat(h.snapshot(host).get("players").get(0).get("timeBankMs").asLong()).isEqualTo(10_000);
    }

    @Test
    void twoMissedTurnsPutAPlayerSittingOutAndTheyAreActedForQuickly() {
        Harness h = new Harness(1);
        Player host = h.host(new TableSettings(2000, 5, 10, 2, 10, 0, 0));
        Player ana = h.guest("Ana");
        h.startGame();

        // Host s'bën asgjë; Ana vepron menjëherë sa vjen radha. Pa time bank, 10 s për radhë.
        int hostTurns = 0;
        for (int i = 0; i < 80 && !h.snapshot(ana).get("players").get(0).get("sittingOut").asBoolean(); i++) {
            Player actor = h.actor();
            if (actor == ana) {
                h.act(ana, h.snapshot(ana).get("actions").get("check").asBoolean() ? "check" : "call", null);
            } else if (actor == host) {
                hostTurns++;
                h.advance(10_100);
            } else {
                h.advance(1_300);
            }
        }
        assertThat(h.snapshot(ana).get("players").get(0).get("sittingOut").asBoolean()).isTrue();
        assertThat(hostTurns).as("dy radhë të humbura").isEqualTo(2);

        // tani vepron brenda ~1.5 s, jo 10 s: kur vjen radha e tij, 2 s mjaftojnë
        for (int i = 0; i < 80 && h.actor() != host; i++) {
            Player actor = h.actor();
            if (actor == ana) h.act(ana, h.snapshot(ana).get("actions").get("check").asBoolean() ? "check" : "call", null);
            else h.advance(1_300);
        }
        assertThat(h.actor()).isSameAs(host);
        h.advance(2_000);
        assertThat(h.actor()).as("lojtari që ka dalë nga loja nuk e mban tavolinën 10 s").isNotSameAs(host);

        // me "sitIn" kthehet në lojë
        h.send(host, "{\"type\":\"sitIn\"}");
        assertThat(h.snapshot(host).get("players").get(0).get("sittingOut").asBoolean()).isFalse();
    }

    // --------------------------------------------------- shkëputja / rilidhja

    @Test
    void disconnectingMarksSittingOutAndReconnectingRestoresTheExactSameState() {
        Harness h = threePlayers(HAND_ONE);
        Player host = h.players.get(0);
        Player ana = h.players.get(1);
        // le të ketë ndodhur diçka në dorë para shkëputjes
        h.act(host, "call", null);

        JsonNode before = h.snapshot(ana).deepCopy();
        ((ObjectNode) before).remove("seq");

        h.disconnect(ana);
        JsonNode hostView = h.snapshot(host);
        JsonNode anaRow = hostView.get("players").get(1);
        assertThat(anaRow.get("connected").asBoolean()).isFalse();
        assertThat(anaRow.get("sittingOut").asBoolean()).isTrue();

        // rilidhja me të njëjtin sekret, lidhje e re
        h.connect(ana);
        JsonNode after = h.snapshot(ana).deepCopy();
        ((ObjectNode) after).remove("seq");
        assertThat(after).as("gjendja pas rilidhjes është identike me atë para shkëputjes").isEqualTo(before);
        assertThat(h.snapshot(host).get("players").get(1).get("connected").asBoolean()).isTrue();
        assertThat(h.snapshot(host).get("players").get(1).get("sittingOut").asBoolean()).isFalse();
    }

    @Test
    void aDisconnectedPlayerIsActedForOnTheirTurnAfterAShortGraceThenFolds() {
        Harness h = threePlayers(HAND_ONE);
        Player host = h.players.get(0);
        Player ana = h.players.get(1);
        h.act(host, "call", null);                            // radha i kalon Ana (SB)
        assertThat(h.actor()).isSameAs(ana);

        h.disconnect(ana);
        h.advance(5_000);
        assertThat(h.actor()).as("ende s'ka vepruar: ka kohë të rilidhet").isNull();   // Ana s'ka lidhje, s'është 'actor' i dukshëm
        assertThat(h.snapshot(host).get("game").get("toAct").asInt()).isEqualTo(1);

        h.advance(4_000);                                     // kaloi 8 s nga shkëputja
        JsonNode game = h.snapshot(host).get("game");
        assertThat(game.get("players").get(1).get("folded").asBoolean()).isTrue();   // detyrim 5 -> fold
    }

    @Test
    void reconnectingBeforeTheAutoActionKeepsTheTurn() {
        Harness h = threePlayers(HAND_ONE);
        Player host = h.players.get(0);
        Player ana = h.players.get(1);
        h.act(host, "call", null);

        h.disconnect(ana);
        h.advance(4_000);
        h.connect(ana);
        h.advance(10_000);
        assertThat(h.snapshot(ana).get("game").get("players").get(1).get("folded").asBoolean()).isFalse();
        assertThat(h.actor()).isSameAs(ana);
        assertThat(h.snapshot(ana).get("actions").isNull()).isFalse();
    }

    @Test
    void aSecondConnectionTakesTheSeatAndTheOldOneIsClosed() {
        Harness h = threePlayers(HAND_ONE);
        Player ana = h.players.get(1);
        String oldPrincipal = ana.principal;

        h.connect(ana);                                       // faqe e dytë me të njëjtin sekret
        JsonNode lastToOld = h.sent.stream().filter(s -> s.principal().equals(oldPrincipal)).reduce((a, b) -> b).orElseThrow().node();
        assertThat(lastToOld.get("type").asText()).isEqualTo("closed");
        assertThat(lastToOld.get("reason").asText()).isEqualTo("replaced");

        // lidhja e vjetër s'mund të bëjë më asgjë
        int count = h.sent.size();
        h.sendAs(oldPrincipal, "{\"type\":\"sync\"}");
        assertThat(h.sent.get(h.sent.size() - 1).node().get("code").asText()).isEqualTo("not_bound");
        assertThat(h.sent.size()).isEqualTo(count + 1);
    }

    @Test
    void aSilentConnectionIsTreatedAsDisconnectedAfterThePingTimeoutAndRecoversWhenItTalksAgain() {
        Harness h = threePlayers(HAND_ONE);
        Player host = h.players.get(0);
        Player ana = h.players.get(1);

        h.advanceExcept(30_000, ana);                         // Ana është heshtur 30 s > 25 s
        assertThat(h.snapshot(host).get("players").get(1).get("connected").asBoolean()).isFalse();
        assertThat(h.snapshot(host).get("players").get(1).get("sittingOut").asBoolean()).isTrue();

        h.send(ana, "{\"type\":\"sync\"}");                   // lidhja ende ekziston dhe flet sërish
        assertThat(h.snapshot(host).get("players").get(1).get("connected").asBoolean()).isTrue();
        assertThat(h.snapshot(host).get("players").get(1).get("sittingOut").asBoolean()).isFalse();
        assertThat(h.snapshot(ana).get("players").get(1).get("connected").asBoolean()).isTrue();
    }

    @Test
    void afterTheReconnectGraceThePlayerLeavesAndTheirChipsLeaveTheGame() {
        // afat i shkurtër i rilidhjes: 20 s
        Harness h = new Harness(1, new OnlineTable.Timing(1_200, 6_000, 1_500, 8_000, 25_000, 20_000, 60_000, 30 * 60_000L));
        Player host = h.host(Harness.settings(1000, 5, 10, 3));
        Player ana = h.guest("Ana");
        h.guest("Beni");
        h.startGame();
        h.disconnect(ana);

        // të dy të tjerët luajnë pasivisht deri në dorën 3
        for (int i = 0; i < 400 && h.snapshot(host).get("game").get("handNumber").asInt() < 3; i++) {
            Player actor = h.actor();
            if (actor == null) h.advance(1_300);
            else h.act(actor, h.snapshot(actor).get("actions").get("check").asBoolean() ? "check" : "call", null);
        }
        JsonNode view = h.snapshot(host);
        assertThat(view.get("game").get("handNumber").asInt()).isGreaterThanOrEqualTo(3);
        JsonNode anaSeat = view.get("game").get("players").get(1);
        assertThat(anaSeat.get("stack").asInt()).as("çipat e saj u hoqën nga loja").isZero();
        assertThat(anaSeat.get("inHand").asBoolean()).isFalse();
        assertThat(view.get("players")).as("s'është më në tavolinë").hasSize(2);
        // sekreti s'vlen më
        assertThatThrownBy(() -> h.service.bind(ana.secret, "poker-late")).isInstanceOf(PokerRequestException.class);
        // asnjë çip s'është humbur apo shtuar
        int total = 0;
        for (JsonNode p : view.get("game").get("players")) total += p.get("stack").asInt() + p.get("committed").asInt();
        assertThat(total).as("çipat e Ana-s që mbetën te pot-et u fituan nga të tjerët").isLessThanOrEqualTo(3000);
    }

    // ------------------------------------------------------------- side pot

    @Test
    void threePlayersAllInProduceAMainPotAndASidePotPaidToTheRightWinners() {
        // dora 1: Host fiton 630 → Host 1320, Ana 690, Beni 990 (Beni humb vetëm blind-in)
        // dora 2 (button = Ana, SB = Beni, BB = Host): Ana AA, Beni KK, Host 55
        Harness h = new Harness(1).script(HAND_ONE, "Kh 5h Ah Kd 5c Ad 2c 7s 9d 3h 4s");
        Player host = h.host(Harness.settings(1000, 5, 10, 3));
        Player ana = h.guest("Ana");
        Player beni = h.guest("Beni");
        h.startGame();

        h.act(host, "call", null);
        h.act(ana, "call", null);
        h.act(beni, "check", null);
        assertThat(h.untilActor()).isSameAs(ana);               // flop: majtas butonit
        h.act(ana, "bet", 300);
        h.act(beni, "fold", null);
        h.act(host, "call", null);
        for (int street = 0; street < 2; street++) {           // turn dhe river
            Player first = h.untilActor();
            h.act(first, "check", null);
            h.act(h.actor(), "check", null);
        }
        untilHand(h, 2, "PREFLOP");
        assertThat(stacks(h.snapshot(host).get("game"))).as("pas dorës 1 dhe blind-eve të dorës 2")
                .containsExactly(1320 - 10, 690, 990 - 5);

        // dora 2: Ana (UTG) all-in 690, Beni (SB) all-in, Host (BB) call
        assertThat(h.untilActor()).isSameAs(ana);
        h.act(ana, "allIn", null);
        h.act(beni, "allIn", null);
        h.act(host, "call", null);
        untilHand(h, 2, "HAND_END");

        JsonNode game = h.snapshot(host).get("game");
        JsonNode pots = game.get("result").get("pots");
        assertThat(pots).hasSize(2);
        assertThat(pots.get(0).get("amount").asInt()).as("pot-i kryesor: 3 × 690").isEqualTo(2070);
        assertThat(pots.get(0).get("eligible")).hasSize(3);
        assertThat(pots.get(0).get("winners")).extracting(JsonNode::asText).containsExactly(ana.id);
        assertThat(pots.get(1).get("amount").asInt()).as("side pot: 2 × 300").isEqualTo(600);
        assertThat(pots.get(1).get("eligible")).extracting(JsonNode::asText).containsExactlyInAnyOrder(host.id, beni.id);
        assertThat(pots.get(1).get("winners")).extracting(JsonNode::asText).containsExactly(beni.id);
        assertThat(stacks(game)).as("Host mban 330 që s'u luajtën").containsExactly(330, 2070, 600);
        assertThat(game.get("result").get("showdown").asBoolean()).isTrue();
    }

    /** Kalon kohën derisa tavolina është te dora e dhënë dhe te rruga e dhënë */
    private static void untilHand(Harness h, int hand, String street) {
        for (int i = 0; i < 80; i++) {
            JsonNode game = h.snapshot(h.players.get(0)).get("game");
            if (game != null && !game.isNull() && game.get("handNumber").asInt() == hand && game.get("street").asText().equals(street)) return;
            h.advance(1_300);
        }
        throw new AssertionError("Dora " + hand + " s'arriti te " + street);
    }

    private static int[] stacks(JsonNode game) {
        int[] stacks = new int[game.get("players").size()];
        for (int i = 0; i < stacks.length; i++) stacks[i] = game.get("players").get(i).get("stack").asInt();
        return stacks;
    }
}
