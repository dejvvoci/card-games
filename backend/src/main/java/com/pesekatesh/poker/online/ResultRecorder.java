package com.pesekatesh.poker.online;

/** Ruan rezultatin e një dore online për një lojtar të loguar (statistikat e Pokerit). */
public interface ResultRecorder {

    /**
     * @param clientId unik për lojtarin dhe dorën (përsëritja s'e dyfishon)
     * @param potWon çipat e fituara nga pot-et në atë dorë, 0 kur humbi
     */
    void record(long userId, String clientId, long potWon);
}
