package com.pesekatesh.poker.engine;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.pesekatesh.poker.engine.PokerTypes.Action;
import com.pesekatesh.poker.engine.PokerTypes.PokerCard;
import com.pesekatesh.poker.engine.PokerTypes.Seat;
import com.pesekatesh.poker.engine.PokerTypes.TableConfig;
import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestFactory;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Motori Java duhet të japë saktësisht të njëjtat rezultate si motori TypeScript. Fixtures janë
 * gjeneruar nga motori TypeScript (referenca) dhe ekzekutohen edhe nga një spec Angular
 * (engine-parity.spec.ts), kështu që të dy implementimet krahasohen me të njëjtat të dhëna.
 */
class EngineParityTest {

    private static final ObjectMapper JSON = new ObjectMapper();
    private static final Path FIXTURES = Path.of("..", "poker-fixtures");

    private static JsonNode load(String name) throws IOException {
        Path file = FIXTURES.resolve(name);
        assertThat(file).as("fixture " + file.toAbsolutePath()).exists();
        return JSON.readTree(Files.readString(file));
    }

    @Test
    void evaluatorMatchesTheReferenceForEveryFixtureHand() throws IOException {
        JsonNode hands = load("evaluator-hands.json");
        assertThat(hands.size()).isGreaterThan(500);

        for (JsonNode expected : hands) {
            Evaluator.Hand hand = Evaluator.evaluate(PokerCard.list(expected.get("cards").asText()));
            String label = expected.get("cards").asText();
            assertThat(hand.category()).as("category of " + label).isEqualTo(expected.get("category").asInt());
            assertThat(hand.score()).as("score of " + label).isEqualTo(expected.get("score").asInt());
            assertThat(JSON.convertValue(hand.cards(), JsonNode.class))
                    .as("best five of " + label)
                    .isEqualTo(JSON.convertValue(PokerCard.list(expected.get("best").asText()), JsonNode.class));
        }
    }

    @TestFactory
    Stream<DynamicTest> everyScenarioMatchesTheReferenceStepByStep() throws IOException {
        JsonNode scenarios = load("engine-scenarios.json");
        assertThat(scenarios.size()).isGreaterThanOrEqualTo(10);
        List<DynamicTest> tests = new ArrayList<>();
        for (JsonNode scenario : scenarios) {
            tests.add(DynamicTest.dynamicTest(scenario.get("name").asText(), () -> play(scenario)));
        }
        return tests.stream();
    }

    private static void play(JsonNode scenario) {
        int seatCount = scenario.get("seats").asInt();
        List<Seat> seats = new ArrayList<>();
        for (int i = 0; i < seatCount; i++) seats.add(new Seat("p" + i, "P" + i, false));
        JsonNode cfg = scenario.get("config");
        PokerTable table = new PokerTable(
                seats,
                new TableConfig(cfg.get("smallBlind").asInt(), cfg.get("bigBlind").asInt(), cfg.get("startingStack").asInt()),
                scenario.get("firstButton").asInt());
        JsonNode stacks = scenario.get("stacks");
        for (int i = 0; i < stacks.size(); i++) table.setStack(i, stacks.get(i).asInt());

        int index = 0;
        for (JsonNode step : scenario.get("steps")) {
            String where = scenario.get("name").asText() + " / step " + index++ + " " + step.get("op").asText();
            boolean mustFail = step.path("error").asBoolean(false);

            Runnable operation = switch (step.get("op").asText()) {
                case "start" -> () -> table.startHand(Deck.completed(PokerCard.list(step.get("deck").asText())));
                case "advance" -> table::advance;
                case "act" -> () -> table.apply(step.get("who").asText(), toAction(step.get("action")));
                default -> throw new IllegalStateException("op i panjohur");
            };

            String before = null;
            if (mustFail) {
                before = snapshot(table);
                assertThatThrownBy(operation::run).as(where).isInstanceOf(RuntimeException.class);
                // veprimi i refuzuar s'ka ndryshuar asgjë
                assertThat(snapshot(table)).as(where + " unchanged").isEqualTo(before);
            } else {
                operation.run();
            }

            JsonNode expect = step.get("expect");
            for (int viewer = 0; viewer < 2; viewer++) {
                JsonNode actual = JSON.valueToTree(table.publicState("p" + viewer));
                assertThat(actual).as(where + " state for p" + viewer).isEqualTo(expect.get("states").get(viewer));
            }
            String actor = table.actorId();
            JsonNode expectedValid = expect.get("valid");
            if (actor == null) {
                assertThat(expectedValid.isNull()).as(where + " no actor").isTrue();
            } else {
                JsonNode actualValid = JSON.valueToTree(table.validActions(actor));
                assertThat(actualValid).as(where + " valid actions").isEqualTo(expectedValid);
            }
        }
    }

    private static String snapshot(PokerTable table) {
        JsonNode state = JSON.valueToTree(table.publicState("p0"));
        return state.toString();
    }

    private static Action toAction(JsonNode node) {
        PokerTypes.ActionType type = PokerTypes.ActionType.fromJson(node.get("type").asText());
        return node.has("amount") ? Action.of(type, node.get("amount").asInt()) : Action.of(type);
    }
}
