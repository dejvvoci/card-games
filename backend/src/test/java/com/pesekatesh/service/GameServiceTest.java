package com.pesekatesh.service;

import com.pesekatesh.model.*;
import org.junit.jupiter.api.Test;

import java.util.List;

import static com.pesekatesh.model.Suit.*;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class GameServiceTest {

    private final GameService service = new GameService();
    private final BotService bots = new BotService();

    private static Card card(Suit suit, int rank) {
        return new Card(suit, rank);
    }

    private static GameState table() {
        GameState state = new GameState("test");
        for (int seat = 0; seat < 4; seat++) {
            state.getPlayers().add(new Player("p" + seat, "P" + seat, true, seat));
        }
        state.resetForNewRound();
        return state;
    }

    /** Shtatat me duar të zgjedhura; radha te vendi 0 */
    @SafeVarargs
    private static GameState sevens(List<Card>... hands) {
        GameState state = table();
        for (int seat = 0; seat < 4; seat++) state.getPlayers().get(seat).getHand().addAll(hands[seat]);
        state.setPhase(GamePhase.KATI_5_SHTATAT);
        state.setCurrentPlayerIndex(0);
        return state;
    }

    private static Player seat(GameState state, int seat) {
        return state.getPlayerBySeat(seat);
    }

    @Test
    void lastCardOfKate1to4DealsTheSevensHands() {
        GameState state = table();
        state.setPhase(GamePhase.KATE_1_4);
        for (int s = 0; s < 4; s++) seat(state, s).getHand().add(card(ROMB, 2 + s));

        for (int s = 0; s < 4; s++) service.playCardKate1to4(state, seat(state, s), card(ROMB, 2 + s));

        assertThat(state.getPhase()).isEqualTo(GamePhase.KATI_5_SHTATAT);
        assertThat(state.getPlayers()).allSatisfy(p -> assertThat(p.getHand()).hasSize(13));
        assertThat(state.getCurrentPlayer().getHand()).contains(card(SPATHI, 7));
    }

    @Test
    void blockedPlayerTakesOneCardFromTheNextPlayerAndLosesTheTurn() {
        GameState state = sevens(
                List.of(card(SPATHI, 7), card(MAC, 2)),
                List.of(card(MAC, 3), card(MAC, 4)),
                List.of(card(SPATHI, 8), card(MAC, 5), card(MAC, 9)),
                List.of(card(SPATHI, 6), card(MAC, 10)));

        service.playCardKati5(state, seat(state, 0), card(SPATHI, 7));
        assertThat(state.getBlockedPlayerSeat()).isEqualTo(1);
        assertThat(state.getBlockedGiverSeat()).isEqualTo(2);

        // edhe kur letra e marrë vlen (8♣), i bllokuari nuk luan në këtë radhë
        service.tradeCard(state, seat(state, 2), card(SPATHI, 8), seat(state, 1));

        assertThat(seat(state, 1).getHand()).containsExactlyInAnyOrder(card(MAC, 3), card(MAC, 4), card(SPATHI, 8));
        assertThat(state.getCurrentPlayerIndex()).isEqualTo(2);
        // vendi 2 s'ka më lëvizje -> merr edhe ai vetëm një letër, nga vendi 3
        assertThat(state.getBlockedPlayerSeat()).isEqualTo(2);
        assertThat(state.getBlockedGiverSeat()).isEqualTo(3);
        assertThatThrownBy(() -> service.playCardKati5(state, seat(state, 1), card(SPATHI, 8)))
                .isInstanceOf(IllegalStateException.class);
    }

    @Test
    void theGiverIsTheNextPlayerWhoStillHasCards() {
        GameState state = sevens(
                List.of(card(SPATHI, 7), card(MAC, 2)),
                List.of(card(MAC, 3)),
                List.of(),
                List.of(card(SPATHI, 6), card(MAC, 10)));
        state.getFinishOrder().add(2);

        service.playCardKati5(state, seat(state, 0), card(SPATHI, 7));

        assertThat(state.getBlockedPlayerSeat()).isEqualTo(1);
        assertThat(state.getBlockedGiverSeat()).isEqualTo(3);
    }

    @Test
    void givingAwayTheLastCardTakesTheNextFinishingPlace() {
        GameState state = sevens(
                List.of(card(SPATHI, 7), card(MAC, 2)),
                List.of(card(MAC, 3)),
                List.of(card(SPATHI, 8)),
                List.of(card(SPATHI, 6), card(MAC, 10)));

        service.playCardKati5(state, seat(state, 0), card(SPATHI, 7));
        service.tradeCard(state, seat(state, 2), card(SPATHI, 8), seat(state, 1));

        assertThat(state.getFinishOrder()).containsExactly(2);
        assertThat(state.getCurrentPlayerIndex()).isEqualTo(3); // radha e dhënësit kalon më tej
    }

    @Test
    void rejectsPlaysOutOfTurn() {
        GameState state = table();
        state.setPhase(GamePhase.KATE_1_4);
        for (int s = 0; s < 4; s++) seat(state, s).getHand().addAll(List.of(card(ROMB, 2 + s), card(ROMB, 9 + s)));

        service.playCardKate1to4(state, seat(state, 0), card(ROMB, 2));

        // klikim i dyfishtë: i njëjti lojtar provon të hedhë letër të dytë
        assertThatThrownBy(() -> service.playCardKate1to4(state, seat(state, 0), card(ROMB, 9)))
                .isInstanceOf(IllegalStateException.class);
        assertThat(seat(state, 0).getHand()).containsExactly(card(ROMB, 9));
    }

    @Test
    void theBotKeepsTheCardItCanPlayItself() {
        GameState state = sevens(List.of(), List.of(), List.of(card(SPATHI, 2), card(ROMB, 7)), List.of());
        state.getSevensBounds().put(SPATHI, new int[]{3, 7});

        Card given = bots.chooseCardToGiveWhenBlocked(state, seat(state, 2), service);

        assertThat(given).isIn(card(SPATHI, 2), card(ROMB, 7)); // të dyja vlejnë: detyrohet të japë njërën
        seat(state, 2).getHand().add(card(MAC, 9));
        assertThat(bots.chooseCardToGiveWhenBlocked(state, seat(state, 2), service)).isEqualTo(card(MAC, 9));
    }

    @Test
    void aNewRoundStartsWithExactlyThirteenCardsEach() {
        GameState state = sevens(List.of(), List.of(card(MAC, 2), card(MAC, 3)), List.of(), List.of());
        state.setRoundNumber(1);
        state.setPhase(GamePhase.ROUND_FINISHED);

        service.advanceToNextRoundOrFinish(state);

        assertThat(state.getPlayers()).allSatisfy(p -> assertThat(p.getHand()).hasSize(13));
        assertThat(state.getPlayers().stream().flatMap(p -> p.getHand().stream()).distinct()).hasSize(52);
    }

    /** Ndeshje të plota me 4 bot-e: asnjëra s'ngrin dhe asnjë letër s'humbet */
    @Test
    void thousandsOfBotMatchesAlwaysFinish() {
        for (int match = 0; match < 1000; match++) {
            GameState state = table();
            state.setShtatatEveryRound(match % 2 == 0);
            state.setRoundNumber(1);
            service.dealNewRound(state, 0);

            int steps = 0;
            while (state.getPhase() != GamePhase.GAME_OVER) {
                assertThat(++steps).as("ndeshja %s ka ngecur", match).isLessThan(5000);
                switch (state.getPhase()) {
                    case KATE_1_4 -> service.playCardKate1to4(state, state.getCurrentPlayer(),
                            bots.chooseCardKate1to4(state, state.getCurrentPlayer(), service));
                    case KATI_5_SHTATAT -> stepSevens(state);
                    case ROUND_FINISHED -> service.advanceToNextRoundOrFinish(state);
                    default -> throw new AssertionError("fazë e papritur: " + state.getPhase());
                }
            }
        }
    }

    private void stepSevens(GameState state) {
        if (state.getBlockedPlayerSeat() != -1) {
            Player giver = seat(state, state.getBlockedGiverSeat());
            Player blocked = seat(state, state.getBlockedPlayerSeat());
            assertThat(service.hasValidSevensMove(state, blocked)).isFalse();
            service.tradeCard(state, giver, bots.chooseCardToGiveWhenBlocked(state, giver, service), blocked);
        } else {
            Player current = state.getCurrentPlayer();
            service.playCardKati5(state, current, bots.chooseCardKati5(state, current, service).orElseThrow());
        }

        int inHands = state.getPlayers().stream().mapToInt(p -> p.getHand().size()).sum();
        int onTable = state.getSevensBounds().values().stream().mapToInt(b -> b[1] - b[0] + 1).sum();
        assertThat(inHands + onTable).isEqualTo(52);
        if (state.getPhase() == GamePhase.ROUND_FINISHED) {
            assertThat(state.getFinishOrder()).containsExactlyInAnyOrder(0, 1, 2, 3);
        }
    }
}
