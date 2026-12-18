package com.pesekatesh.poker.online;

import com.fasterxml.jackson.core.JsonParser;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.json.JsonMapper;

/**
 * JSON i rreptë për çdo gjë që vjen nga klienti: asnjë konvertim i heshtur (p.sh. "30" ose 30.7
 * nuk bëhen 30), asnjë fushë dublikate, madhësi e kufizuar.
 */
final class Json {

    static final ObjectMapper MAPPER = JsonMapper.builder()
            .enable(JsonParser.Feature.STRICT_DUPLICATE_DETECTION)
            .build();

    private Json() {}

    static JsonNode parseObject(String text, int maxLength) {
        if (text == null || text.isBlank() || text.length() > maxLength) {
            throw PokerRequestException.badRequest("Message is empty or too large.");
        }
        try {
            JsonNode node = MAPPER.readTree(text);
            if (node == null || !node.isObject()) throw PokerRequestException.badRequest("Message must be a JSON object.");
            return node;
        } catch (JsonProcessingException e) {
            throw PokerRequestException.badRequest("Message is not valid JSON.");
        }
    }

    /** Numër i plotë brenda int; null kur fusha mungon ose është null; gabim për çdo gjë tjetër */
    static Integer integer(JsonNode node, String field) {
        JsonNode value = node.get(field);
        if (value == null || value.isNull()) return null;
        if (!value.isIntegralNumber() || !value.canConvertToInt()) {
            throw PokerRequestException.badRequest("'" + field + "' must be a whole number.");
        }
        return value.intValue();
    }

    static int requiredInteger(JsonNode node, String field) {
        Integer value = integer(node, field);
        if (value == null) throw PokerRequestException.badRequest("'" + field + "' is required.");
        return value;
    }

    static String string(JsonNode node, String field) {
        JsonNode value = node.get(field);
        if (value == null || value.isNull()) return null;
        if (!value.isTextual()) throw PokerRequestException.badRequest("'" + field + "' must be text.");
        return value.textValue();
    }

    static boolean requiredBoolean(JsonNode node, String field) {
        JsonNode value = node.get(field);
        if (value == null || !value.isBoolean()) throw PokerRequestException.badRequest("'" + field + "' must be true or false.");
        return value.booleanValue();
    }

    static String write(Object value) {
        try {
            return MAPPER.writeValueAsString(value);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Serializimi dështoi", e);
        }
    }
}
