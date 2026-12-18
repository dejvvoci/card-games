package com.pesekatesh.poker.online;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.pesekatesh.config.WebSocketConfig;
import com.pesekatesh.poker.PokerHandResult;
import com.pesekatesh.poker.PokerHandResultRepository;
import com.pesekatesh.poker.engine.Deck;
import com.pesekatesh.user.AuthTokenService;
import com.pesekatesh.user.User;
import com.pesekatesh.user.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.mockito.ArgumentCaptor;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.SpringBootConfiguration;
import org.springframework.boot.autoconfigure.EnableAutoConfiguration;
import org.springframework.boot.autoconfigure.jdbc.DataSourceAutoConfiguration;
import org.springframework.boot.autoconfigure.orm.jpa.HibernateJpaAutoConfiguration;
import org.springframework.boot.autoconfigure.data.jpa.JpaRepositoriesAutoConfiguration;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.messaging.converter.StringMessageConverter;
import org.springframework.messaging.simp.stomp.StompFrameHandler;
import org.springframework.messaging.simp.stomp.StompHeaders;
import org.springframework.messaging.simp.stomp.StompSession;
import org.springframework.messaging.simp.stomp.StompSessionHandlerAdapter;
import org.springframework.web.socket.WebSocketHttpHeaders;
import org.springframework.web.socket.client.standard.StandardWebSocketClient;
import org.springframework.web.socket.messaging.WebSocketStompClient;

import java.lang.reflect.Type;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.function.BooleanSupplier;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.timeout;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * Integrim i vërtetë: Tomcat me portë të rastësishme, REST për krijim/hyrje, dhe dy klientë STOMP
 * nëpër /ws-poker që luajnë një ndeshje heads-up deri në eliminim, pa asnjë lidhje me bazën e të dhënave.
 */
@SpringBootTest(classes = OnlineIntegrationTest.TestApp.class, webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class OnlineIntegrationTest {

    private static final ObjectMapper JSON = new ObjectMapper();

    @SpringBootConfiguration
    @EnableAutoConfiguration(exclude = {DataSourceAutoConfiguration.class, HibernateJpaAutoConfiguration.class,
            JpaRepositoriesAutoConfiguration.class})
    @Import({WebSocketConfig.class, PokerWebSocketConfig.class, PokerSocketController.class,
            StompPokerPublisher.class, PokerOnlineController.class, DbResultRecorder.class})
    static class TestApp {
        @Bean
        PokerTableService tables(PokerPublisher publisher, ResultRecorder recorder) {
            // pauza të shkurtra që ndeshja të mbarojë shpejt; ora dhe RNG janë të vërteta
            OnlineTable.Timing fast = new OnlineTable.Timing(30, 200, 100, 1_000, 25_000, 60_000, 60_000, 30 * 60_000L);
            return new PokerTableService(publisher, recorder, System::currentTimeMillis, Deck::shuffled, Deck::secureInt, fast);
        }
    }

    @MockBean
    AuthTokenService tokenService;
    @MockBean
    UserRepository userRepository;
    @MockBean
    PokerHandResultRepository resultRepository;
    @Autowired
    PokerTableService service;
    @LocalServerPort
    int port;

    private final HttpClient http = HttpClient.newHttpClient();

    @BeforeEach
    void loggedInHost() {
        User host = mock(User.class);
        when(host.getId()).thenReturn(1L);
        when(host.getUsername()).thenReturn("Host");
        when(tokenService.resolveUserId("host-token")).thenReturn(Optional.of(1L));
        when(userRepository.findById(1L)).thenReturn(Optional.of(host));
    }

    // ------------------------------------------------------------------ REST

    private record Reply(int status, JsonNode body) {}

    private Reply post(String path, String token, String body) throws Exception {
        HttpRequest.Builder request = HttpRequest.newBuilder(URI.create("http://localhost:" + port + path))
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(body));
        if (token != null) request.header("Authorization", "Bearer " + token);
        HttpResponse<String> response = http.send(request.build(), HttpResponse.BodyHandlers.ofString());
        return new Reply(response.statusCode(), JSON.readTree(response.body()));
    }

    private Reply get(String path) throws Exception {
        HttpResponse<String> response = http.send(
                HttpRequest.newBuilder(URI.create("http://localhost:" + port + path)).GET().build(),
                HttpResponse.BodyHandlers.ofString());
        return new Reply(response.statusCode(), JSON.readTree(response.body()));
    }

    @Test
    void restRejectsWhatItShouldAndNeverLeaksSecrets() throws Exception {
        assertThat(post("/api/poker/tables", null, "{}").status()).as("pa llogari").isEqualTo(401);
        assertThat(post("/api/poker/tables", "wrong-token", "{}").status()).isEqualTo(401);
        assertThat(post("/api/poker/tables", "host-token", "{\"startingStack\":\"1000\"}").status()).isEqualTo(400);
        assertThat(post("/api/poker/tables", "host-token", "{\"maxPlayers\":9}").status()).isEqualTo(400);
        assertThat(post("/api/poker/tables", "host-token", "not json").status()).isEqualTo(400);
        assertThat(get("/api/poker/tables/AAAAAAAAAA").status()).isEqualTo(404);
        assertThat(get("/api/poker/tables/short").status()).isEqualTo(404);

        Reply created = post("/api/poker/tables", "host-token", "{\"maxPlayers\":3}");
        assertThat(created.status()).isEqualTo(200);
        String code = created.body().get("code").asText();
        assertThat(code).hasSize(PokerTableService.CODE_LENGTH);
        assertThat(created.body().get("seatSecret").asText()).hasSizeGreaterThanOrEqualTo(30);

        Reply info = get("/api/poker/tables/" + code);
        assertThat(info.status()).isEqualTo(200);
        assertThat(info.body().toString()).doesNotContain(created.body().get("seatSecret").asText());
        assertThat(info.body().get("joinable").asBoolean()).isTrue();

        assertThat(post("/api/poker/tables/" + code + "/join", null, "{}").status()).as("pa nofkë").isEqualTo(400);
        assertThat(post("/api/poker/tables/" + code + "/join", null, "{\"nickname\":\"<b>x</b>\"}").status()).isEqualTo(400);
        Reply guest = post("/api/poker/tables/" + code + "/join", null, "{\"nickname\":\"Ana\"}");
        assertThat(guest.status()).isEqualTo(200);
        assertThat(guest.body().get("seatSecret").asText()).isNotEqualTo(created.body().get("seatSecret").asText());
        assertThat(post("/api/poker/tables/" + code + "/join", null, "{\"nickname\":\"ANA\"}").body().get("code").asText())
                .isEqualTo("nickname_taken");
    }

    // ---------------------------------------------------------------- STOMP

    /** Një klient STOMP si ai i shfletuesit: lidhet me sekretin e ulëses dhe ruan çdo mesazh që merr */
    private final class Client {
        final String secret;
        final StompSession session;
        final List<JsonNode> messages = new CopyOnWriteArrayList<>();
        volatile boolean autoPlay;

        Client(String secret) throws Exception {
            this.secret = secret;
            WebSocketStompClient stomp = new WebSocketStompClient(new StandardWebSocketClient());
            stomp.setMessageConverter(new StringMessageConverter());
            StompHeaders headers = new StompHeaders();
            headers.add("seat-secret", secret);
            this.session = stomp.connectAsync("ws://localhost:" + port + "/ws-poker", new WebSocketHttpHeaders(),
                    headers, new StompSessionHandlerAdapter() { }).get(4, TimeUnit.SECONDS);
            session.subscribe("/user/queue/poker", new StompFrameHandler() {
                @Override
                public Type getPayloadType(StompHeaders headers) {
                    return String.class;
                }

                @Override
                public void handleFrame(StompHeaders headers, Object payload) {
                    try {
                        JsonNode message = JSON.readTree((String) payload);
                        messages.add(message);
                        if (autoPlay) react(message);
                    } catch (Exception e) {
                        throw new IllegalStateException(e);
                    }
                }
            });
            send("{\"type\":\"sync\"}");
        }

        void send(String json) {
            session.send("/app/poker/command", json);
        }

        /** Si lojtari: kur ka radhën dhe ka all-in/call, e bën; asgjë tjetër nuk mjafton për heads-up me 100 */
        private void react(JsonNode m) {
            if (!"snapshot".equals(m.path("type").asText()) || m.get("actions").isNull()) return;
            JsonNode actions = m.get("actions");
            String type = !actions.get("allIn").isNull() ? "allIn" : !actions.get("call").isNull() ? "call" : "check";
            send("{\"type\":\"action\",\"version\":" + m.get("version").asInt() + ",\"action\":{\"type\":\"" + type + "\"}}");
        }

        JsonNode last() {
            JsonNode last = null;
            for (JsonNode m : messages) {
                if ("snapshot".equals(m.path("type").asText()) && (last == null || m.get("seq").asLong() >= last.get("seq").asLong())) last = m;
            }
            return last;
        }

        boolean phase(String phase) {
            JsonNode last = last();
            return last != null && phase.equals(last.get("phase").asText());
        }
    }

    private static void await(String what, BooleanSupplier condition) throws InterruptedException {
        long deadline = System.currentTimeMillis() + 30_000;
        while (System.currentTimeMillis() < deadline) {
            if (condition.getAsBoolean()) return;
            Thread.sleep(25);
        }
        throw new AssertionError("S'u arrit brenda 30 s: " + what);
    }

    @Test
    @Timeout(120)
    void twoRealClientsPlayHeadsUpUntilOneIsEliminated() throws Exception {
        Reply created = post("/api/poker/tables", "host-token",
                "{\"startingStack\":100,\"smallBlind\":5,\"bigBlind\":10,\"maxPlayers\":2,\"turnSeconds\":10,\"timeBankSeconds\":0}");
        String code = created.body().get("code").asText();
        Reply guest = post("/api/poker/tables/" + code + "/join", null, "{\"nickname\":\"Ana\"}");
        String hostSecret = created.body().get("seatSecret").asText();
        String guestSecret = guest.body().get("seatSecret").asText();

        // lidhja me sekret të gabuar merr menjëherë ERROR dhe mbyllet (jo heshtje që kalon në timeout)
        long started = System.currentTimeMillis();
        assertThatThrownBy(() -> new Client("not-a-real-secret")).isInstanceOf(ExecutionException.class);
        assertThat(System.currentTimeMillis() - started).as("refuzim i shpejtë").isLessThan(3_000);

        Client host = new Client(hostSecret);
        Client ana = new Client(guestSecret);
        host.autoPlay = true;
        ana.autoPlay = true;
        await("dhoma e pritjes", () -> host.last() != null && ana.last() != null
                && host.last().get("players").size() == 2 && ana.last().get("players").size() == 2);
        assertThat(host.last().get("phase").asText()).isEqualTo("LOBBY");
        assertThat(host.last().get("table").get("youId").asText()).isEqualTo(created.body().get("playerId").asText());
        assertThat(ana.last().get("table").get("youId").asText()).isEqualTo(guest.body().get("playerId").asText());

        ana.send("{\"type\":\"ready\",\"ready\":true}");
        await("ana gati", () -> host.last().get("players").get(1).get("ready").asBoolean());
        host.send("{\"type\":\"start\"}");

        await("fundi i ndeshjes", () -> host.phase("FINISHED") && ana.phase("FINISHED"));

        // të dy kanë të njëjtin fitues; i vetmi me çipa është ai
        JsonNode hostEnd = host.last();
        JsonNode anaEnd = ana.last();
        assertThat(hostEnd.get("winnerId").asText()).isEqualTo(anaEnd.get("winnerId").asText());
        int withChips = 0;
        for (JsonNode p : hostEnd.get("game").get("players")) if (p.get("stack").asInt() > 0) withChips++;
        assertThat(withChips).isEqualTo(1);
        assertThat(hostEnd.get("game").get("players").get(0).get("stack").asInt()
                + hostEnd.get("game").get("players").get(1).get("stack").asInt()).isEqualTo(200);

        // asnjë mesazh s'ka sekretet e askujt, dhe kundërshtari s'u pa para showdown-it
        for (Client client : List.of(host, ana)) {
            for (JsonNode m : client.messages) {
                assertThat(m.toString()).doesNotContain(hostSecret).doesNotContain(guestSecret);
                if (!"snapshot".equals(m.path("type").asText()) || m.get("game").isNull()) continue;
                JsonNode game = m.get("game");
                boolean open = "SHOWDOWN".equals(game.get("street").asText())
                        || (!game.get("result").isNull() && game.get("result").get("showdown").asBoolean());
                for (JsonNode p : game.get("players")) {
                    boolean mine = p.get("id").asText().equals(m.get("table").get("youId").asText());
                    if (!mine && !open) assertThat(p.get("holeCards").isNull()).as("letrat e kundërshtarit").isTrue();
                }
            }
        }

        // llogaria e Host-it regjistrohet në statistika, mysafiri jo
        ArgumentCaptor<PokerHandResult> saved = ArgumentCaptor.forClass(PokerHandResult.class);
        verify(resultRepository, timeout(5_000).atLeastOnce()).save(saved.capture());
        assertThat(saved.getAllValues()).allSatisfy(r -> {
            assertThat((String) ReflectionTestUtils.getField(r, "clientId")).startsWith("online:" + code + ":").endsWith(":1");
            assertThat(r.getPotWon()).isBetween(0L, 200L);
        });

        host.session.disconnect();
        ana.session.disconnect();
    }
}
