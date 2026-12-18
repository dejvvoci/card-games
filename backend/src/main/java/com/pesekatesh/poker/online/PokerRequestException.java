package com.pesekatesh.poker.online;

/** Kërkesë e refuzuar nga serveri: `code` është i qëndrueshëm për ndërfaqen, `message` për njeriun. */
public class PokerRequestException extends RuntimeException {

    private final String code;
    private final int status;

    public PokerRequestException(int status, String code, String message) {
        super(message);
        this.status = status;
        this.code = code;
    }

    public static PokerRequestException badRequest(String message) {
        return new PokerRequestException(400, "bad_request", message);
    }

    public static PokerRequestException forbidden(String code, String message) {
        return new PokerRequestException(403, code, message);
    }

    public static PokerRequestException conflict(String code, String message) {
        return new PokerRequestException(409, code, message);
    }

    public static PokerRequestException notFound(String message) {
        return new PokerRequestException(404, "not_found", message);
    }

    public static PokerRequestException tooMany(String message) {
        return new PokerRequestException(429, "rate_limited", message);
    }

    public String code() { return code; }

    public int status() { return status; }
}
