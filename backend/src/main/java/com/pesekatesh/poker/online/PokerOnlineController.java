package com.pesekatesh.poker.online;

import com.fasterxml.jackson.databind.JsonNode;
import com.pesekatesh.poker.online.PokerTableService.Joined;
import com.pesekatesh.user.AuthTokenService;
import com.pesekatesh.user.User;
import com.pesekatesh.user.UserRepository;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;

/** Krijimi i tavolinës private dhe hyrja me kod ftese; loja vetë ecën me WebSocket (/ws-poker). */
@RestController
@RequestMapping("/api/poker/tables")
public class PokerOnlineController {

    private static final int MAX_BODY = 1024;

    private final PokerTableService service;
    private final AuthTokenService tokenService;
    private final UserRepository userRepository;

    public PokerOnlineController(PokerTableService service, AuthTokenService tokenService,
                                 UserRepository userRepository) {
        this.service = service;
        this.tokenService = tokenService;
        this.userRepository = userRepository;
    }

    /** Krijimi kërkon llogari; host-i ulet vetë në tavolinë */
    @PostMapping
    public ResponseEntity<?> create(@RequestBody(required = false) String body,
                                    @RequestHeader(value = "Authorization", required = false) String authHeader,
                                    HttpServletRequest request) {
        User user = currentUser(authHeader)
                .orElseThrow(() -> new PokerRequestException(401, "unauthorized", "You need to be logged in to create a table."));
        TableSettings settings = TableSettings.parse(parse(body));
        Joined joined = service.create(user.getId(), user.getUsername(), settings, clientIp(request));
        return ResponseEntity.ok(response(joined));
    }

    /** Të dhëna publike për faqen e ftesës (pa sekrete) */
    @GetMapping("/{code}")
    public ResponseEntity<?> info(@PathVariable String code, HttpServletRequest request) {
        return ResponseEntity.ok(service.info(code, clientIp(request)));
    }

    /** Mysafiri jep nofkën; përdoruesi i loguar hyn me emrin e llogarisë */
    @PostMapping("/{code}/join")
    public ResponseEntity<?> join(@PathVariable String code,
                                  @RequestBody(required = false) String body,
                                  @RequestHeader(value = "Authorization", required = false) String authHeader,
                                  HttpServletRequest request) {
        JsonNode json = parse(body);
        Integer slot = Json.integer(json, "slot");
        Optional<User> user = currentUser(authHeader);
        Joined joined = user.isPresent()
                ? service.join(code, user.get().getUsername(), user.get().getId(), slot, clientIp(request))
                : service.join(code, Json.string(json, "nickname"), null, slot, clientIp(request));
        return ResponseEntity.ok(response(joined));
    }

    private static Map<String, Object> response(Joined joined) {
        Map<String, Object> response = new LinkedHashMap<>();
        response.put("code", joined.code());
        response.put("playerId", joined.playerId());
        response.put("seatSecret", joined.seatSecret());
        return response;
    }

    private static JsonNode parse(String body) {
        return Json.parseObject(body == null || body.isBlank() ? "{}" : body, MAX_BODY);
    }

    /** Një token i pavlefshëm trajtohet si mysafir: lidhja vazhdon me nofkë */
    private Optional<User> currentUser(String authHeader) {
        if (authHeader == null || !authHeader.startsWith("Bearer ")) return Optional.empty();
        return tokenService.resolveUserId(authHeader.substring("Bearer ".length()).trim())
                .flatMap(userRepository::findById);
    }

    /** Pas proxy-t të Render, hyrja e fundit e X-Forwarded-For është ajo që shtoi proxy-ja vetë */
    static String clientIp(HttpServletRequest request) {
        String forwarded = request.getHeader("X-Forwarded-For");
        if (forwarded != null && !forwarded.isBlank()) {
            String[] parts = forwarded.split(",");
            return parts[parts.length - 1].trim();
        }
        return request.getRemoteAddr();
    }

    @ExceptionHandler(PokerRequestException.class)
    public ResponseEntity<Map<String, String>> rejected(PokerRequestException e) {
        return ResponseEntity.status(e.status()).body(Map.of("code", e.code(), "message", e.getMessage()));
    }
}
