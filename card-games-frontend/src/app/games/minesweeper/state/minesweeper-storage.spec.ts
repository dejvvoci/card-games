import { LEVEL_SIZE } from '../engine/levels';
import { newGame, openCell } from './minesweeper-game';
import {
  DEFAULT_ZOOM,
  loadCustom,
  loadGame,
  loadQuestionMarks,
  loadZoom,
  saveCustom,
  saveGame,
  saveQuestionMarks,
  saveZoom,
} from './minesweeper-storage';

const KEY = 'card-games-session:minesweeper:ana';

describe('minesweeper storage', () => {
  beforeEach(() => localStorage.clear());

  it('keeps a game in progress exactly as it was', () => {
    const game = {
      ...openCell(newGame('intermediate', LEVEL_SIZE.intermediate, 9), 5, 5),
      elapsedMs: 4321,
    };
    saveGame('ana', game);
    expect(loadGame('ana')).toEqual(game);
  });

  it('keeps games of different users apart', () => {
    saveGame('ana', newGame('beginner', LEVEL_SIZE.beginner, 1));
    expect(loadGame('besa')).toBeNull();
  });

  it('returns null when there is nothing or the data is broken', () => {
    expect(loadGame('ana')).toBeNull();
    localStorage.setItem(KEY, '{nuk është json');
    expect(loadGame('ana')).toBeNull();
    localStorage.setItem(KEY, 'null');
    expect(loadGame('ana')).toBeNull();
  });

  describe('refuses games that were tampered with', () => {
    const tampered = (change: (game: Record<string, any>) => void) => {
      const game = JSON.parse(
        JSON.stringify(openCell(newGame('beginner', LEVEL_SIZE.beginner, 2), 4, 4)),
      );
      change(game);
      localStorage.setItem(KEY, JSON.stringify(game));
      return loadGame('ana');
    };

    it('accepts the untouched copy', () => {
      expect(tampered(() => {})).not.toBeNull();
    });

    it('rejects a ranked level with the wrong size', () => {
      expect(tampered((g) => (g['level'] = 'expert'))).toBeNull();
    });

    it('rejects unknown levels, missing ids and non-numeric times', () => {
      expect(tampered((g) => (g['level'] = 'legjendar'))).toBeNull();
      expect(tampered((g) => delete g['id'])).toBeNull();
      expect(tampered((g) => (g['elapsedMs'] = 'shumë'))).toBeNull();
    });

    it('rejects cell lists of the wrong length or with unknown states', () => {
      expect(tampered((g) => g['board'].cells.pop())).toBeNull();
      expect(tampered((g) => g['board'].mine.push(false))).toBeNull();
      expect(tampered((g) => (g['board'].cells[0] = 'hapur'))).toBeNull();
    });

    it('rejects a board whose mine count does not match', () => {
      expect(tampered((g) => (g['board'].mine = g['board'].mine.map(() => false)))).toBeNull();
      expect(tampered((g) => (g['board'].mines = 999))).toBeNull();
    });

    it('rejects a custom board outside the allowed sizes', () => {
      expect(
        tampered((g) => {
          g['level'] = 'custom';
          g['board'].rows = 2;
        }),
      ).toBeNull();
    });
  });

  it('remembers the settings and falls back to defaults for junk', () => {
    expect(loadQuestionMarks()).toBe(false);
    saveQuestionMarks(true);
    expect(loadQuestionMarks()).toBe(true);

    expect(loadZoom()).toBe(DEFAULT_ZOOM);
    saveZoom(1.5);
    expect(loadZoom()).toBe(1.5);
    localStorage.setItem('card-games-settings:minesweeper-zoom', '37');
    expect(loadZoom()).toBe(DEFAULT_ZOOM);

    saveCustom({ rows: 20, cols: 10, mines: 30 });
    expect(loadCustom()).toEqual({ rows: 20, cols: 10, mines: 30 });
    localStorage.setItem('card-games-settings:minesweeper-custom', '{"rows":3,"cols":3,"mines":9}');
    expect(loadCustom().rows).toBeGreaterThanOrEqual(5);
  });
});
