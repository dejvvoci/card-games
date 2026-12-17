package com.pesekatesh.config;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

import javax.sql.DataSource;
import java.sql.Connection;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.List;

/**
 * Supabase i ekspozon tabelat e skemës "public" përmes API-t të vet publik. Me Row Level Security
 * aktive dhe pa asnjë policy, ai API s'lexon e s'shkruan dot asgjë. Backend-i nuk preket, sepse
 * lidhet si pronar i tabelave. Ekzekutohet pasi Hibernate i ka krijuar tabelat.
 */
@Component
public class RowLevelSecurity {

    private static final Logger log = LoggerFactory.getLogger(RowLevelSecurity.class);
    private static final List<String> TABLES = List.of("app_user", "game_result", "sudoku_result", "friendship",
            "poker_hand_result", "minesweeper_result");

    private final DataSource dataSource;

    public RowLevelSecurity(DataSource dataSource) {
        this.dataSource = dataSource;
    }

    @EventListener(ApplicationReadyEvent.class)
    public void enable() {
        for (String table : TABLES) {
            try (Connection conn = dataSource.getConnection(); Statement stmt = conn.createStatement()) {
                stmt.execute("ALTER TABLE " + table + " ENABLE ROW LEVEL SECURITY");
            } catch (SQLException ex) {
                log.warn("RLS nuk u aktivizua për {}: {}", table, ex.getMessage());
            }
        }
    }
}
