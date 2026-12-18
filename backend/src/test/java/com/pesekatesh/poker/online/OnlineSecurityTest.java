package com.pesekatesh.poker.online;

import com.fasterxml.jackson.databind.JsonNode;
import com.pesekatesh.poker.engine.PokerTypes.PokerCard;
import com.pesekatesh.poker.online.Harness.Player;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * TESTI I SIGURISË: serverin e provojmë si e sheh një kundërshtar kopjues. Çdo mesazh që serveri i
 * dërgon një klienti ruhet si tekst JSON, dhe pas disa lojërave të plota kontrollojmë çdo letër që
 * del në ato mesazhe: një letër e fshehur e dikujt tjetër (ose e dekut) s'duhet të shfaqet kurrë
 * para showdown-it, në asnjë fushë, e as e koduar diku.
 */
class OnlineSecurityTest {

    /** Letrat e një dore sipas dekut që dha serveri: kush mori çfarë dhe cili është board-i i vërtetë */
    private record Truth(Map<String, Set<String>> holes, List<String> board) {}

    private static String key(PokerCard card) {
        return card.suit().name() + card.rank();
    }

    private static String key(JsonNode card) {
        return card.get("suit").asText() + card.get("rank").asInt();
    }

    /** Ndarja e letrave: dy raunde nga njëra, duke nisur majtas butonit, vetëm për ata që ishin në dorë */
    private static Truth truth(Harness h, JsonNode game) {
        List<PokerCard> deck = h.dealtDecks.get(game.get("handNumber").asInt() - 1);
        JsonNode players = game.get("players");
        int n = players.size();
        int dealt = 0;
        for (JsonNode p : players) if (p.get("inHand").asBoolean()) dealt++;

        Map<String, Set<String>> holes = new HashMap<>();
        int button = game.get("button").asInt();
        int k = 0;
        for (int i = 1; i <= n; i++) {
            JsonNode p = players.get((button + i) % n);
            if (!p.get("inHand").asBoolean()) continue;
            holes.put(p.get("id").asText(), Set.of(key(deck.get(k)), key(deck.get(dealt + k))));
            k++;
        }
        List<String> board = new ArrayList<>();
        for (int i = 0; i < 5; i++) board.add(key(deck.get(2 * dealt + i)));
        return new Truth(holes, board);
    }

    private static void collectCards(JsonNode node, List<String> found) {
        if (node.isObject()) {
            if (node.has("suit") && node.has("rank")) found.add(key(node));
            node.fields().forEachRemaining(e -> collectCards(e.getValue(), found));
        } else if (node.isArray()) {
            node.forEach(child -> collectCards(child, found));
        }
    }

    /** Hedh AssertionError kur mesazhi i dërguar këtij lojtari ka diçka që s'duhej parë */
    private static void assertNothingLeaks(Harness h, Player viewer, JsonNode message, List<Player> everyone) {
        String text = message.toString();
        for (Player other : everyone) {
            assertThat(text).as("sekreti i ulëses së " + other.name).doesNotContain(other.secret);
            if (other != viewer) {
                for (String principal : other.principals) assertThat(text).doesNotContain(principal);
            }
        }
        assertThat(text).doesNotContain("\"deck\"").doesNotContain("seatSecret").doesNotContain("\"secret\"");

        List<String> cards = new ArrayList<>();
        collectCards(message, cards);
        JsonNode game = message.get("game");
        if (game == null || game.isNull()) {
            assertThat(cards).as("letra pa lojë").isEmpty();
            return;
        }

        Truth truth = truth(h, game);
        String me = message.get("table").get("youId").asText();
        assertThat(me).isEqualTo(viewer.id);

        JsonNode board = game.get("board");
        for (int i = 0; i < board.size(); i++) {
            assertThat(key(board.get(i))).as("board-i duhet të jetë vetëm ai që është hapur").isEqualTo(truth.board().get(i));
        }

        boolean revealed = "SHOWDOWN".equals(game.get("street").asText())
                || (!game.get("result").isNull() && game.get("result").get("showdown").asBoolean());
        Set<String> allowed = new HashSet<>(truth.holes().getOrDefault(me, Set.of()));
        for (JsonNode b : board) allowed.add(key(b));
        for (JsonNode p : game.get("players")) {
            JsonNode hole = p.get("holeCards");
            String id = p.get("id").asText();
            boolean visible = hole != null && !hole.isNull();
            boolean mayBeVisible = id.equals(me) || (revealed && !p.get("folded").asBoolean() && p.get("inHand").asBoolean());
            assertThat(visible).as("holeCards të " + id + " para showdown-it").isEqualTo(mayBeVisible && p.get("inHand").asBoolean());
            if (mayBeVisible) allowed.addAll(truth.holes().getOrDefault(id, Set.of()));
        }
        assertThat(allowed).containsAll(cards);
    }

    // ------------------------------------------------------------- lojtari i rastësishëm

    /** Zgjedh një veprim të vlefshëm, me peshë: fold/check/call/bet/raise/all-in */
    private static String randomAction(JsonNode actions, Random rng) {
        int roll = rng.nextInt(100);
        boolean check = actions.get("check").asBoolean();
        boolean canCall = !actions.get("call").isNull();
        String passive = check ? "{\"type\":\"check\"}" : canCall ? "{\"type\":\"call\"}" : "{\"type\":\"fold\"}";
        if (roll < 12 && !check) return "{\"type\":\"fold\"}";
        if (roll < 82) return passive;
        JsonNode sized = !actions.get("bet").isNull() ? actions.get("bet") : actions.get("raise");
        if (roll < 97 && !sized.isNull()) {
            int min = sized.get("min").asInt();
            int max = sized.get("max").asInt();
            // shumica e basteve janë të vegjël, që loja të zgjasë disa duar; ndonjëherë shkon deri në fund
            int amount = min + rng.nextInt((max - min) / 4 + 1);
            String type = !actions.get("bet").isNull() ? "bet" : "raise";
            return "{\"type\":\"" + type + "\",\"amount\":" + amount + "}";
        }
        if (!actions.get("allIn").isNull()) return "{\"type\":\"allIn\"}";
        return passive;
    }

    private record Played(int showdowns, int foldWins, int hands) {}

    private static Played playToTheEnd(Harness h, long seed) {
        Random rng = new Random(seed);
        h.host(Harness.settings(800, 5, 10, 3));
        h.guest("Ana");
        h.guest("Beni");
        h.startGame();

        for (int step = 0; step < 6000; step++) {
            if (h.players.stream().anyMatch(p -> "FINISHED".equals(h.snapshot(p).get("phase").asText()))) break;
            Player actor = h.actor();
            if (actor == null) {
                h.advance(1_300);
                continue;
            }
            h.actJson(actor, randomAction(h.snapshot(actor).get("actions"), rng));
        }
        assertThat(h.players.stream().anyMatch(p -> "FINISHED".equals(h.snapshot(p).get("phase").asText())))
                .as("loja duhet të mbarojë").isTrue();

        int showdowns = 0;
        int foldWins = 0;
        Set<Integer> seen = new HashSet<>();
        for (JsonNode m : h.messagesTo(h.players.get(0))) {
            JsonNode game = m.get("game");
            if (game == null || game.isNull() || game.get("result").isNull()) continue;
            if (!seen.add(game.get("handNumber").asInt())) continue;
            if (game.get("result").get("showdown").asBoolean()) showdowns++;
            else foldWins++;
        }
        return new Played(showdowns, foldWins, seen.size());
    }

    @Test
    void noMessageLeaksAnotherPlayersHoleCardsOverManyFullHands() {
        int showdowns = 0;
        int foldWins = 0;
        int hands = 0;
        int checked = 0;
        for (long seed : new long[] {11, 22, 33, 44, 55, 66, 77, 88, 99, 111, 122, 133}) {
            Harness h = new Harness(seed);
            Played played = playToTheEnd(h, seed);
            showdowns += played.showdowns();
            foldWins += played.foldWins();
            hands += played.hands();

            for (Player viewer : h.players) {
                for (JsonNode message : h.messagesTo(viewer)) {
                    assertNothingLeaks(h, viewer, message, h.players);
                    checked++;
                }
            }
        }
        // provë që testi s'është bosh: pati shumë mesazhe, showdown-e dhe fitore me fold
        assertThat(checked).isGreaterThan(1_000);
        assertThat(hands).isGreaterThan(60);
        assertThat(showdowns).isGreaterThan(15);
        assertThat(foldWins).isGreaterThan(8);
    }

    @Test
    void theCheckerCatchesALeak() {
        // kontroll negativ: një mesazh i dikujt tjetër i paraqitur si i imi duhet të dështojë
        Harness h = new Harness(7);
        h.host(Harness.settings(1000, 5, 10, 3));
        h.guest("Ana");
        h.guest("Beni");
        h.startGame();

        Player me = h.players.get(1);
        JsonNode theirs = h.snapshot(h.players.get(0));
        // viewer-i në mesazh s'përputhet me marrësin
        assertThatThrownBy(() -> assertNothingLeaks(h, me, theirs, h.players)).isInstanceOf(AssertionError.class);

        // një holeCards i vënë me dorë te kundërshtari duhet të kapet
        com.fasterxml.jackson.databind.node.ObjectNode tampered = h.snapshot(me).deepCopy();
        com.fasterxml.jackson.databind.node.ObjectNode other = (com.fasterxml.jackson.databind.node.ObjectNode)
                tampered.get("game").get("players").get(0);
        JsonNode theirHole = h.snapshot(h.players.get(0)).get("game").get("players").get(0).get("holeCards");
        other.set("holeCards", theirHole == null || theirHole.isNull() ? tampered.get("game").get("players").get(1).get("holeCards") : theirHole);
        assertThatThrownBy(() -> assertNothingLeaks(h, me, tampered, h.players)).isInstanceOf(AssertionError.class);
    }

    @Test
    void theWinnerOfAFoldIsOnlyShownWhenTheyChooseToShow() {
        // hand 1: Host (button, UTG) ka AA, Ana KQ, Beni 7-2
        Harness h = new Harness(3).script("Kc 7h As Qc 2d Ad 9s 8d 4c Jh 3d");
        Player host = h.host(Harness.settings(1000, 5, 10, 3));
        Player ana = h.guest("Ana");
        Player beni = h.guest("Beni");
        h.startGame();

        assertThat(h.actor()).isSameAs(host);
        h.act(host, "raise", 30);
        h.act(h.actor(), "fold", null);
        h.act(h.actor(), "fold", null);

        JsonNode afterFold = h.snapshot(ana);
        assertThat(afterFold.get("game").get("street").asText()).isEqualTo("HAND_END");
        assertThat(afterFold.get("game").get("result").get("showdown").asBoolean()).isFalse();

        String hostHole = h.snapshot(host).get("game").get("players").get(0).get("holeCards").toString();
        assertThat(hostHole).contains("\"rank\":14");
        // kundërshtarët s'e kanë parë asnjëherë dorën e fituesit
        for (Player other : List.of(ana, beni)) {
            for (JsonNode m : h.messagesTo(other)) {
                assertThat(m.toString()).doesNotContain(hostHole);
                assertThat(m.toString()).doesNotContain("\"holeCards\":[{\"suit\":\"MAC\",\"rank\":14}");
            }
            assertThat(h.snapshot(other).get("canShow").asBoolean()).isFalse();
        }
        assertThat(h.snapshot(host).get("canShow").asBoolean()).isTrue();

        // kush s'e fitoi dorën s'mund ta shfaqë; kjo s'ndryshon asgjë
        h.send(ana, "{\"type\":\"show\"}");
        assertThat(h.lastError(ana).get("code").asText()).isEqualTo("not_allowed");

        h.send(host, "{\"type\":\"show\"}");
        for (Player other : List.of(ana, beni)) {
            JsonNode seat = h.snapshot(other).get("game").get("players").get(0);
            assertThat(seat.get("holeCards").toString()).isEqualTo(hostHole);
            // vetëm fituesi u hap: dy lojtarët që bënë fold mbeten të fshehur
            assertThat(h.snapshot(other).get("game").get("players").get(1).get("holeCards").isNull()
                    || h.snapshot(other).get("game").get("players").get(1).get("id").asText().equals(other.id)).isTrue();
        }
        // pas "Show" s'mund ta bëjë dy herë
        h.send(host, "{\"type\":\"show\"}");
        assertThat(h.lastError(host).get("code").asText()).isEqualTo("not_allowed");
    }

    @Test
    void aConnectionWithoutAValidSeatSecretCannotBind() {
        Harness h = new Harness(5);
        h.host(Harness.settings(1000, 5, 10, 3));
        assertThatThrownBy(() -> h.service.bind("not-a-secret", "poker-x")).isInstanceOf(PokerRequestException.class);
        assertThatThrownBy(() -> h.service.bind(h.players.get(0).id, "poker-x"))
                .as("id-ja publike e ulëses s'është sekret").isInstanceOf(PokerRequestException.class);
    }

    @Test
    void anUnboundConnectionGetsNothingAndChangesNothing() {
        Harness h = new Harness(5);
        Player host = h.host(Harness.settings(1000, 5, 10, 3));
        h.guest("Ana");
        h.startGame();
        int before = h.snapshot(host).get("version").asInt();

        h.sendAs("poker-intruder", "{\"type\":\"start\"}");
        h.sendAs("poker-intruder", "{\"type\":\"action\",\"version\":" + before + ",\"action\":{\"type\":\"fold\"}}");

        assertThat(h.table().version()).isEqualTo(before);
        List<JsonNode> toIntruder = h.sent.stream().filter(s -> s.principal().equals("poker-intruder")).map(Harness.Sent::node).toList();
        assertThat(toIntruder).hasSize(2).allSatisfy(m -> assertThat(m.get("code").asText()).isEqualTo("not_bound"));
    }

    @Test
    void theIdentityComesFromTheConnectionNotFromTheMessage() {
        // ana dërgon një veprim duke pretenduar se është Host: serveri e injoron çdo "playerId" në mesazh
        Harness h = new Harness(5).script("Kc 7h As Qc 2d Ad 9s 8d 4c Jh 3d");
        Player host = h.host(Harness.settings(1000, 5, 10, 3));
        Player ana = h.guest("Ana");
        h.guest("Beni");
        h.startGame();
        assertThat(h.actor()).isSameAs(host);

        int version = h.snapshot(host).get("version").asInt();
        h.send(ana, "{\"type\":\"action\",\"playerId\":\"" + host.id + "\",\"seat\":0,\"version\":" + version
                + ",\"action\":{\"type\":\"fold\"}}");

        assertThat(h.lastError(ana).get("code").asText()).isEqualTo("not_your_turn");
        assertThat(h.table().version()).isEqualTo(version);
    }
}
