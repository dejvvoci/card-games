package com.pesekatesh.poker.online;

import com.fasterxml.jackson.databind.JsonNode;
import com.pesekatesh.poker.online.Harness.Player;
import org.junit.jupiter.api.Test;

import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** Tavolina private: cilësimet, kodi i ftesës, dhoma e pritjes, fillimi, largimi, rematch, skadimi. */
class OnlineLobbyTest {

    private static PokerRequestException rejected(Runnable action) {
        try {
            action.run();
        } catch (PokerRequestException e) {
            return e;
        }
        throw new AssertionError("Pritej PokerRequestException");
    }

    private static TableSettings parse(String json) {
        return TableSettings.parse(Json.parseObject(json, 1024));
    }

    // ----------------------------------------------------------- cilësimet

    @Test
    void settingsAreValidatedAndDefaultsFillTheGaps() {
        assertThat(parse("{}")).isEqualTo(TableSettings.defaults());
        assertThat(parse("{\"startingStack\":5000,\"smallBlind\":25,\"bigBlind\":50,\"maxPlayers\":4,\"turnSeconds\":45,"
                + "\"timeBankSeconds\":0,\"blindsUpEveryHands\":10}"))
                .isEqualTo(new TableSettings(5000, 25, 50, 4, 45, 0, 10));

        for (String bad : List.of(
                "{\"startingStack\":99}", "{\"startingStack\":1000001}", "{\"startingStack\":-5}",
                "{\"smallBlind\":0}", "{\"smallBlind\":20,\"bigBlind\":10}", "{\"bigBlind\":101}",   // stack < 10 BB
                "{\"maxPlayers\":1}", "{\"maxPlayers\":7}",
                "{\"turnSeconds\":9}", "{\"turnSeconds\":121}",
                "{\"timeBankSeconds\":-1}", "{\"timeBankSeconds\":301}",
                "{\"blindsUpEveryHands\":1}", "{\"blindsUpEveryHands\":51}", "{\"blindsUpEveryHands\":-3}",
                "{\"startingStack\":\"1000\"}", "{\"startingStack\":1000.5}", "{\"maxPlayers\":null,\"turnSeconds\":true}")) {
            assertThatThrownBy(() -> parse(bad)).as(bad).isInstanceOf(PokerRequestException.class);
        }
    }

    @Test
    void inviteCodesAreLongRandomAndUnambiguous() {
        Set<String> codes = new HashSet<>();
        for (int i = 0; i < 40; i++) {
            Harness other = new Harness(i);
            other.host(TableSettings.defaults());
            codes.add(other.code);
            assertThat(other.code).hasSize(PokerTableService.CODE_LENGTH).matches("[A-HJKMNP-Z2-9]+");
        }
        assertThat(PokerTableService.CODE_LENGTH).isGreaterThanOrEqualTo(8);
        assertThat(codes).as("40 kode të ndryshëm").hasSize(40);
    }

    @Test
    void theInvitePageShowsNoSecretsAndUnknownCodesLookTheSame() {
        Harness h = new Harness(1);
        Player host = h.host(TableSettings.defaults());
        Player ana = h.guest("Ana");

        Map<String, Object> info = h.service.info(h.code.toLowerCase(), "9.9.9.9");
        String text = Json.write(info);
        assertThat(text).contains("Host", "Ana").doesNotContain(host.secret).doesNotContain(ana.secret);
        assertThat(info).containsEntry("joinable", true).containsEntry("seated", 2);

        for (String code : List.of("ZZZZZZZZZZ", "abc", "", "../../etc", "ABCD EFGH12")) {
            PokerRequestException e = rejected(() -> h.service.info(code, "9.9.9.9"));
            assertThat(e.status()).as(code).isEqualTo(404);
        }
    }

    @Test
    void lookupsAreRateLimitedPerAddress() {
        Harness h = new Harness(1);
        h.connect(h.host(TableSettings.defaults()));
        for (int i = 0; i < 60; i++) h.service.info(h.code, "7.7.7.7");
        assertThat(rejected(() -> h.service.info(h.code, "7.7.7.7")).status()).isEqualTo(429);
        h.service.info(h.code, "7.7.7.8");                      // një adresë tjetër s'preket
        h.advance(61_000);
        h.service.info(h.code, "7.7.7.7");
    }

    // ------------------------------------------------------- hyrja në tavolinë

    @Test
    void nicknamesAreValidatedAndUniqueAtTheTable() {
        Harness h = new Harness(1);
        h.host(TableSettings.defaults());
        for (String bad : List.of("", "   ", "a".repeat(21), "<script>", "Ana/Beni", "-start", "a\u0000b", "😀😀")) {
            PokerRequestException e = rejected(() -> h.guest(bad));
            assertThat(e.status()).as(bad).isEqualTo(400);
        }
        h.guest("Émilie-Zoë_1");
        h.guest("  Ana   Maria ");
        assertThat(h.peek(h.players.get(0)).get("players").get(2).get("nickname").asText()).isEqualTo("Ana Maria");
        PokerRequestException duplicate = rejected(() -> h.guest("ana maria"));
        assertThat(duplicate.code()).isEqualTo("nickname_taken");
        // emri i llogarisë i zënë zgjidhet vetë: Host 2
        h.account(2L, "Host");
        assertThat(h.peek(h.players.get(0)).get("players").toString()).contains("Host 2");
    }

    @Test
    void theTableHasSeatsAndFillsUp() {
        Harness h = new Harness(1);
        h.host(Harness.settings(1000, 5, 10, 3));
        h.guest("Ana");
        assertThat(rejected(() -> h.service.join(h.code, "Dup", null, 0, "5.5.5.5")).code()).isEqualTo("seat_taken");
        assertThat(rejected(() -> h.service.join(h.code, "Dup", null, 3, "5.5.5.5")).status()).isEqualTo(400);
        assertThat(rejected(() -> h.service.join(h.code, "Dup", null, -1, "5.5.5.5")).status()).isEqualTo(400);
        h.service.join(h.code, "Beni", null, 2, "5.5.5.5");
        assertThat(rejected(() -> h.guest("Late")).code()).isEqualTo("full");
    }

    @Test
    void aPlayerCanMoveToAFreeSeatInTheWaitingRoomOnly() {
        Harness h = new Harness(1);
        Player host = h.host(Harness.settings(1000, 5, 10, 4));
        Player ana = h.guest("Ana");
        h.connect(host);
        h.connect(ana);

        h.send(ana, "{\"type\":\"move\",\"slot\":3}");
        assertThat(h.snapshot(host).get("players").get(1).get("slot").asInt()).isEqualTo(3);
        h.send(ana, "{\"type\":\"move\",\"slot\":0}");
        assertThat(h.lastError(ana).get("code").asText()).isEqualTo("seat_taken");
        h.send(ana, "{\"type\":\"move\",\"slot\":4}");
        assertThat(h.lastError(ana).get("code").asText()).isEqualTo("bad_request");
        h.send(ana, "{\"type\":\"move\",\"slot\":1.5}");
        assertThat(h.lastError(ana).get("code").asText()).isEqualTo("bad_request");

        h.send(ana, "{\"type\":\"ready\",\"ready\":true}");
        h.send(host, "{\"type\":\"start\"}");
        h.send(ana, "{\"type\":\"move\",\"slot\":2}");
        assertThat(h.lastError(ana).get("code").asText()).isEqualTo("not_allowed");
    }

    @Test
    void theWaitingRoomShowsWhoIsReadyAndOnlyTheHostStartsWithTwoOrMorePlayers() {
        Harness h = new Harness(1);
        Player host = h.host(Harness.settings(1000, 5, 10, 4));
        h.connect(host);
        h.send(host, "{\"type\":\"start\"}");
        assertThat(h.lastError(host).get("code").asText()).isEqualTo("not_enough_players");

        Player ana = h.guest("Ana");
        Player beni = h.guest("Beni");
        h.connect(ana);
        h.connect(beni);
        h.send(ana, "{\"type\":\"ready\",\"ready\":true}");

        JsonNode view = h.snapshot(host);
        assertThat(view.get("phase").asText()).isEqualTo("LOBBY");
        assertThat(view.get("game").isNull()).isTrue();
        assertThat(view.get("players").get(0).get("host").asBoolean()).isTrue();
        assertThat(view.get("players").get(1).get("ready").asBoolean()).isTrue();
        assertThat(view.get("players").get(2).get("ready").asBoolean()).isFalse();

        h.send(ana, "{\"type\":\"start\"}");
        assertThat(h.lastError(ana).get("code").asText()).isEqualTo("not_host");
        h.send(host, "{\"type\":\"start\"}");
        assertThat(h.lastError(host).get("code").asText()).isEqualTo("not_ready");
        assertThat(h.table().phase()).isEqualTo(OnlineTable.Phase.LOBBY);

        h.send(beni, "{\"type\":\"ready\",\"ready\":true}");
        h.send(beni, "{\"type\":\"ready\",\"ready\":false}");
        h.send(host, "{\"type\":\"start\"}");
        assertThat(h.lastError(host).get("code").asText()).isEqualTo("not_ready");
        h.send(beni, "{\"type\":\"ready\",\"ready\":true}");
        h.send(host, "{\"type\":\"start\"}");
        assertThat(h.table().phase()).isEqualTo(OnlineTable.Phase.PLAYING);

        // pas fillimit s'hyhet më
        assertThat(rejected(() -> h.guest("Vonë")).code()).isEqualTo("started");
        // dhe çdo lojtar sheh vetëm letrat e veta
        assertThat(h.snapshot(ana).get("game").get("players").get(1).get("holeCards")).hasSize(2);
        assertThat(h.snapshot(ana).get("game").get("players").get(0).get("holeCards").isNull()).isTrue();
    }

    @Test
    void anAccountThatJoinsAgainGetsItsOwnSeatBack() {
        Harness h = new Harness(1);
        h.host(TableSettings.defaults());
        Player first = h.account(7L, "Ana");
        PokerTableService.Joined again = h.service.join(h.code, "Ana", 7L, null, "4.4.4.4");
        assertThat(again.playerId()).isEqualTo(first.id);
        assertThat(again.seatSecret()).isEqualTo(first.secret);
        assertThat(h.table().seatedCount()).isEqualTo(2);
    }

    // --------------------------------------------------------- largimi / mbyllja

    @Test
    void whenTheHostLeavesTheWaitingRoomTheNextPlayerBecomesHostAndTheLastOneClosesTheTable() {
        Harness h = new Harness(1);
        Player host = h.host(TableSettings.defaults());
        Player ana = h.guest("Ana");
        Player beni = h.guest("Beni");
        h.connect(host);
        h.connect(ana);
        h.connect(beni);

        h.send(host, "{\"type\":\"leave\"}");
        assertThat(h.messagesTo(host).get(h.messagesTo(host).size() - 1).get("reason").asText()).isEqualTo("left");
        assertThat(h.snapshot(ana).get("table").get("hostId").asText()).isEqualTo(ana.id);
        assertThat(h.snapshot(ana).get("players")).hasSize(2);
        assertThat(rejected(() -> h.service.bind(host.secret, "poker-back")).status()).isEqualTo(404);

        h.send(ana, "{\"type\":\"leave\"}");
        h.send(beni, "{\"type\":\"leave\"}");
        assertThat(h.service.tableCount()).isZero();
        assertThat(h.service.secretCount()).isZero();
        assertThat(rejected(() -> h.service.info(h.code, "3.3.3.3")).status()).isEqualTo(404);
    }

    @Test
    void someoneWhoNeverConnectsIsRemovedFromTheWaitingRoomAndAnAbandonedTableDisappears() {
        Harness h = new Harness(1);
        Player host = h.host(TableSettings.defaults());
        h.guest("Fantazmë");                                  // u fut me REST por s'u lidh kurrë
        h.connect(host);

        h.advance(61_000);
        assertThat(h.snapshot(host).get("players")).hasSize(1);

        // host-i i vetëm largohet pa u kthyer: tavolina e braktisur mbyllet
        Harness g = new Harness(2);
        g.host(TableSettings.defaults());
        assertThat(g.service.tableCount()).isEqualTo(1);
        g.advance(61_000);
        assertThat(g.service.tableCount()).isZero();
    }

    @Test
    void aTableExpiresAfterThirtyMinutesWithoutActivityAndEveryoneIsToldAndLockedOut() {
        Harness h = new Harness(1);
        Player host = h.host(TableSettings.defaults());
        Player ana = h.guest("Ana");
        h.connect(host);
        h.connect(ana);

        h.advance(29 * 60_000);                               // vetëm "ping"-e: s'janë veprimtari
        assertThat(h.service.tableCount()).isEqualTo(1);
        h.send(ana, "{\"type\":\"ready\",\"ready\":true}");   // veprimtari reale rinis kohën
        h.advance(29 * 60_000);
        assertThat(h.service.tableCount()).isEqualTo(1);

        h.advance(2 * 60_000);
        assertThat(h.service.tableCount()).isZero();
        assertThat(h.service.secretCount()).isZero();
        JsonNode closed = h.messagesTo(ana).stream().filter(m -> "closed".equals(m.path("type").asText())).findFirst().orElseThrow();
        assertThat(closed.get("reason").asText()).isEqualTo("expired");
        assertThat(rejected(() -> h.service.bind(host.secret, "poker-x")).status()).isEqualTo(404);
    }

    // ----------------------------------------------------- kufizime krijimi

    @Test
    void creatingTablesIsLimitedPerUserAndPerTime() {
        Harness h = new Harness(1);
        for (int i = 0; i < 3; i++) h.service.create(5L, "U", TableSettings.defaults(), "8.8.8.8");
        assertThat(rejected(() -> h.service.create(5L, "U", TableSettings.defaults(), "8.8.8.8")).code()).isEqualTo("too_many_tables");
        // përdorues tjetër, e njëjta adresë: ende lejohet
        h.service.create(6L, "V", TableSettings.defaults(), "8.8.8.8");

        // kufiri në kohë: 5 krijime në 10 minuta për përdorues, edhe nëse i mbyll
        Harness g = new Harness(2);
        for (int i = 0; i < 5; i++) {
            PokerTableService.Joined joined = g.service.create(9L, "U", TableSettings.defaults(), "6.6.6." + i);
            g.service.table(joined.code()).close("test");
        }
        assertThat(rejected(() -> g.service.create(9L, "U", TableSettings.defaults(), "6.6.6.9")).status()).isEqualTo(429);
        g.advance(10 * 60_000 + 1);
        g.service.create(9L, "U", TableSettings.defaults(), "6.6.6.9");
    }

    // ---------------------------------------------------- statistikat dhe bllindat

    @Test
    void onlineResultsAreRecordedForAccountsOnlyAndOncePerHand() {
        Harness h = new Harness(1).script("Kc 7h As Qc 2d Ad 9s 8d 4c Jh 3d");
        Player host = h.host(Harness.settings(1000, 5, 10, 3));      // llogari 1
        Player ana = h.account(2L, "Ana");
        h.guest("Beni");                                              // mysafir: s'regjistrohet
        h.startGame();

        h.act(host, "raise", 30);
        h.act(h.actor(), "fold", null);
        h.act(h.actor(), "fold", null);

        assertThat(h.results).hasSize(2);
        // pot-i i vërtetë është 25: bast-i i pabarazuar i Host-it (20) i kthehet para ndarjes
        assertThat(h.results.get(0)).isEqualTo(new Harness.Result(1L, "online:" + h.code + ":1:1", 25));
        assertThat(h.results.get(1)).isEqualTo(new Harness.Result(2L, "online:" + h.code + ":1:2", 0));
        assertThat(h.results.get(0).clientId().length()).isLessThanOrEqualTo(64);

        h.advance(30_000);                                    // ende s'ka shtuar dublikat nga ndonjë tick
        assertThat(h.results.stream().map(Harness.Result::clientId).distinct().count()).isEqualTo(h.results.size());
        assertThat(ana.id).isNotEqualTo(host.id);
    }

    @Test
    void blindsGoUpEveryNHandsWhenConfigured() {
        Harness h = new Harness(1);
        Player host = h.host(new TableSettings(1000, 5, 10, 2, 30, 60, 3));
        h.guest("Ana");
        h.startGame();

        int[] bigBlindAtHand = new int[7];
        Integer[] announced = new Integer[7];
        for (int i = 0; i < 400; i++) {
            JsonNode view = h.snapshot(host);
            int hand = view.get("game").get("handNumber").asInt();
            if (hand >= 7) break;
            bigBlindAtHand[hand] = view.get("game").get("config").get("bigBlind").asInt();
            announced[hand] = view.get("table").get("blindsUpAfterHand").isNull() ? null : view.get("table").get("blindsUpAfterHand").asInt();
            Player actor = h.actor();
            if (actor == null) h.advance(1_300);
            else h.act(actor, "fold", null);
        }
        assertThat(bigBlindAtHand).containsExactly(0, 10, 10, 10, 20, 20, 20);
        assertThat(announced[1]).isEqualTo(3);
        assertThat(announced[4]).isEqualTo(6);
    }

    // -------------------------------------------- largimi gjatë lojës dhe rematch

    @Test
    void leavingMidGameFoldsRemovesTheChipsEndsTheGameAndTheHostCanRematch() {
        Harness h = new Harness(1);
        Player host = h.host(Harness.settings(1000, 5, 10, 2));
        Player ana = h.guest("Ana");
        h.startGame();

        h.send(ana, "{\"type\":\"leave\"}");
        assertThat(h.messagesTo(ana).get(h.messagesTo(ana).size() - 1).get("reason").asText()).isEqualTo("left");
        assertThat(h.snapshot(host).get("players").get(1).get("leaving").asBoolean()).isTrue();

        // sa vjen radha e saj, bën fold; dora mbaron, pastaj çipat e saj hiqen dhe Host mbetet i vetmi
        h.untilPhase("FINISHED");
        JsonNode view = h.snapshot(host);
        assertThat(view.get("winnerId").asText()).isEqualTo(host.id);
        assertThat(view.get("game").get("players").get(1).get("stack").asInt()).isZero();
        assertThat(view.get("players")).hasSize(1);

        // pa kundërshtar s'ka rematch të dobishëm, por e dërgon në dhomën e pritjes me të njëjtat cilësime
        int versionBefore = view.get("version").asInt();
        h.send(host, "{\"type\":\"rematch\"}");
        JsonNode lobby = h.snapshot(host);
        assertThat(lobby.get("phase").asText()).isEqualTo("LOBBY");
        assertThat(lobby.get("table").get("settings").get("startingStack").asInt()).isEqualTo(1000);
        assertThat(lobby.get("version").asInt()).isGreaterThan(versionBefore);
    }

    @Test
    void afterAnEliminationOnlyTheHostCanStartARematchWithTheSameSettingsAndFreshStacks() {
        // heads-up me 100 çipa: Host (AA) all-in, Ana (KK) call → Host fiton gjithçka
        Harness h = new Harness(1).script("Kh As Kd Ad 2c 7s 9d 3h 4s");
        Player host = h.host(Harness.settings(100, 5, 10, 2));
        Player ana = h.guest("Ana");
        h.startGame();

        assertThat(h.actor()).isSameAs(host);
        h.act(host, "allIn", null);
        h.act(ana, "call", null);
        h.untilPhase("FINISHED");

        JsonNode view = h.snapshot(ana);
        assertThat(view.get("winnerId").asText()).isEqualTo(host.id);
        assertThat(view.get("game").get("players").get(1).get("stack").asInt()).isZero();
        assertThat(view.get("game").get("players").get(0).get("stack").asInt()).isEqualTo(200);
        int oldVersion = view.get("version").asInt();

        h.send(ana, "{\"type\":\"rematch\"}");
        assertThat(h.lastError(ana).get("code").asText()).isEqualTo("not_host");
        h.send(host, "{\"type\":\"rematch\"}");
        JsonNode lobby = h.snapshot(ana);
        assertThat(lobby.get("phase").asText()).isEqualTo("LOBBY");
        assertThat(lobby.get("players").get(0).get("ready").asBoolean()).isTrue();      // host
        assertThat(lobby.get("players").get(1).get("ready").asBoolean()).isFalse();
        assertThat(lobby.get("table").get("settings").get("startingStack").asInt()).isEqualTo(100);

        h.send(host, "{\"type\":\"start\"}");
        assertThat(h.lastError(host).get("code").asText()).isEqualTo("not_ready");
        h.send(ana, "{\"type\":\"ready\",\"ready\":true}");
        h.send(host, "{\"type\":\"start\"}");
        JsonNode again = h.snapshot(ana);
        assertThat(again.get("phase").asText()).isEqualTo("PLAYING");
        assertThat(again.get("game").get("handNumber").asInt()).isEqualTo(1);
        assertThat(again.get("version").asInt()).as("versioni s'kthehet mbrapsht: veprimet e vjetra mbeten të pavlefshme").isGreaterThan(oldVersion);
        int total = 0;
        for (JsonNode p : again.get("game").get("players")) total += p.get("stack").asInt() + p.get("committed").asInt();
        assertThat(total).isEqualTo(200);
    }
}
