import {
  Board,
  arm,
  blankBoard,
  boardWithMines,
  checkWin,
  chord,
  countFlags,
  createBoard,
  indexOf,
  minesLeft,
  neighborsOf,
  reveal,
  statusOf,
  toggleFlag,
} from './board';
import { LEVEL_SIZE, RANKED_LEVELS, customError } from './levels';

/** "*" = minë, "." = bosh; ["*..", "..."] është një tabelë 2×3 */
function layout(...rows: string[]): Board {
  const mines = rows.flatMap((row, r) =>
    [...row].flatMap((ch, c) => (ch === '*' ? [r * row.length + c] : [])),
  );
  return boardWithMines(rows.length, rows[0].length, mines);
}

const openCount = (board: Board) => board.cells.filter((s) => s === 'open').length;

describe('minesweeper board', () => {
  it('never puts a mine on the first click or around it, for 1000 seeds', () => {
    const clicks = [
      { r: 0, c: 0 },
      { r: 0, c: 8 },
      { r: 8, c: 0 },
      { r: 8, c: 8 },
      { r: 4, c: 4 },
      { r: 0, c: 4 },
    ];
    for (let seed = 0; seed < 1000; seed++) {
      const click = clicks[seed % clicks.length];
      const board = createBoard(9, 9, 10, click, seed);
      const safe = [
        indexOf(board, click.r, click.c),
        ...neighborsOf(board, indexOf(board, click.r, click.c)),
      ];
      expect(safe.some((i) => board.mine[i])).toBe(false);
    }
  });

  it('has exactly the requested number of mines and the right numbers around them', () => {
    for (const level of RANKED_LEVELS) {
      const { rows, cols, mines } = LEVEL_SIZE[level];
      for (let seed = 1; seed <= 20; seed++) {
        const board = createBoard(rows, cols, mines, { r: seed % rows, c: seed % cols }, seed);
        expect(board.mine.filter(Boolean).length).toBe(mines);
        board.adjacent.forEach((count, i) => {
          expect(count).toBe(neighborsOf(board, i).filter((n) => board.mine[n]).length);
        });
      }
    }
  });

  it('gives the same board for the same seed and click, and another one for another seed', () => {
    const make = (seed: number) => createBoard(16, 16, 40, { r: 3, c: 3 }, seed).mine;
    expect(make(42)).toEqual(make(42));
    expect(make(42)).not.toEqual(make(43));
  });

  it('makes the first click open an area, never a lone number', () => {
    for (let seed = 0; seed < 300; seed++) {
      const click = { r: seed % 16, c: (seed * 7) % 30 };
      const board = reveal(createBoard(16, 30, 99, click, seed), click.r, click.c);
      const first = indexOf(board, click.r, click.c);
      expect(board.adjacent[first]).toBe(0);
      // të paktën qeliza e klikuar dhe të gjithë fqinjët e saj (në kënd janë vetëm 3)
      expect(openCount(board)).toBeGreaterThanOrEqual(1 + neighborsOf(board, first).length);
    }
  });

  it('opens a huge empty area without recursion', () => {
    const board = createBoard(400, 400, 10, { r: 200, c: 200 }, 5);
    const opened = reveal(board, 200, 200);
    // 160 000 qeliza: me rekursion kjo do të thyente stack-un
    expect(openCount(opened)).toBeGreaterThan(159_000);
    expect(opened.exploded).toBeNull();
  });

  it('stops the opened area at numbers, flags and mines', () => {
    // një mur minash në kolonën 2: zona e hapur s'e kalon dot
    const board = layout('..*..', '..*..', '..*..');
    const opened = reveal(toggleFlag(board, 2, 0), 0, 0);
    expect(opened.cells[indexOf(board, 2, 0)]).toBe('flag');
    expect(opened.cells[indexOf(board, 1, 1)]).toBe('open');
    for (const r of [0, 1, 2]) {
      for (const c of [2, 3, 4]) expect(opened.cells[indexOf(board, r, c)]).toBe('closed');
    }
  });

  it('loses when a mine is opened and keeps the stepped mine', () => {
    const board = layout('*..', '...', '...');
    const lost = reveal(board, 0, 0);
    expect(lost.exploded).toBe(0);
    expect(statusOf(lost)).toBe('lost');
    expect(reveal(lost, 2, 2)).toBe(lost);
    expect(toggleFlag(lost, 2, 2)).toBe(lost);
  });

  it('leaves flags, open cells and out-of-range clicks alone', () => {
    const board = layout('*..', '...', '...');
    const flagged = toggleFlag(board, 0, 0);
    expect(reveal(flagged, 0, 0)).toBe(flagged);
    const opened = reveal(board, 2, 2);
    expect(reveal(opened, 2, 2)).toBe(opened);
    expect(reveal(board, -1, 0)).toBe(board);
    expect(reveal(board, 0, 3)).toBe(board);
    expect(reveal(board, 0.5, 1)).toBe(board);
  });

  it('cycles flag, question mark and back, never on an open cell', () => {
    const board = layout('*..', '...', '...');
    const states = (withQuestion: boolean) => {
      const seen: string[] = [];
      let next = board;
      for (let i = 0; i < 4; i++) {
        next = toggleFlag(next, 0, 0, withQuestion);
        seen.push(next.cells[0]);
      }
      return seen;
    };
    expect(states(false)).toEqual(['flag', 'closed', 'flag', 'closed']);
    expect(states(true)).toEqual(['flag', 'question', 'closed', 'flag']);

    const opened = reveal(board, 2, 2);
    expect(toggleFlag(opened, 2, 2)).toBe(opened);
  });

  it('keeps flags placed before the first click', () => {
    const blank = toggleFlag(blankBoard(9, 9, 10, 3), 8, 8);
    const armed = arm(blank, { r: 0, c: 0 });
    expect(armed.armed).toBe(true);
    expect(armed.cells[indexOf(armed, 8, 8)]).toBe('flag');
    expect(armed.mine.filter(Boolean)).toHaveLength(10);
  });

  it('counts the mines left, going negative with too many flags', () => {
    let board = layout('*..', '...', '...');
    expect(minesLeft(board)).toBe(1);
    board = toggleFlag(toggleFlag(board, 1, 1), 2, 2);
    expect(countFlags(board)).toBe(2);
    expect(minesLeft(board)).toBe(-1);
  });

  describe('chording', () => {
    const board = () => layout('*...', '....', '....');

    it('opens the neighbours of a number once the flags match it', () => {
      let b = reveal(board(), 1, 1);
      expect(b.adjacent[indexOf(b, 1, 1)]).toBe(1);
      b = toggleFlag(b, 0, 0);
      const chorded = chord(b, 1, 1);
      expect(chorded.cells[indexOf(b, 0, 1)]).toBe('open');
      expect(chorded.cells[indexOf(b, 1, 0)]).toBe('open');
      expect(chorded.exploded).toBeNull();
    });

    it('does nothing while the flags are fewer or more than the number', () => {
      const opened = reveal(board(), 1, 1);
      expect(chord(opened, 1, 1)).toBe(opened);
      const two = toggleFlag(toggleFlag(opened, 0, 0), 0, 1);
      expect(chord(two, 1, 1)).toBe(two);
    });

    it('loses when one of the flags is wrong', () => {
      const wrong = toggleFlag(reveal(board(), 1, 1), 0, 1);
      const lost = chord(wrong, 1, 1);
      expect(statusOf(lost)).toBe('lost');
      expect(lost.exploded).toBe(0);
    });

    it('ignores closed cells and empty areas', () => {
      const b = board();
      expect(chord(b, 2, 3)).toBe(b);
      const opened = reveal(b, 2, 3);
      expect(chord(opened, 2, 3)).toBe(opened);
    });
  });

  describe('winning', () => {
    it('is won once every safe cell is open, with flags put on the remaining mines', () => {
      let board = layout('*.', '..');
      expect(checkWin(board)).toBe(false);
      board = reveal(reveal(reveal(board, 0, 1), 1, 0), 1, 1);
      expect(checkWin(board)).toBe(true);
      expect(statusOf(board)).toBe('won');
      expect(board.cells[0]).toBe('flag');
      expect(toggleFlag(board, 0, 0)).toBe(board);
    });

    it('is not won by flagging, nor before the first click', () => {
      const board = layout('*.', '..');
      expect(checkWin(toggleFlag(board, 0, 0))).toBe(false);
      expect(statusOf(blankBoard(9, 9, 10, 1))).toBe('ready');
    });

    it('can be won by a chord', () => {
      // reveal(1, 2) hap gjithçka përveç minës dhe qelizës (1, 0), që e hap chord-i
      let board = reveal(layout('*..', '...'), 1, 2);
      expect(statusOf(board)).toBe('playing');
      board = chord(toggleFlag(board, 0, 0), 1, 1);
      expect(statusOf(board)).toBe('won');
    });
  });

  it('refuses boards that cannot keep the first click safe', () => {
    expect(() => blankBoard(3, 3, 1)).toThrow();
    expect(() => blankBoard(9, 9, 72)).toThrow();
    expect(() => blankBoard(9, 9, 71)).not.toThrow();
    expect(() => blankBoard(9, 9, 0)).toThrow();
    expect(() => createBoard(9, 9, 10, { r: 9, c: 0 }, 1)).toThrow();
  });
});

describe('custom boards', () => {
  const size = (rows: number, cols: number, mines: number) => ({ rows, cols, mines });

  it('accepts sensible sizes', () => {
    expect(customError(size(10, 10, 15))).toBeNull();
    expect(customError(size(40, 40, 1590))).toBeNull();
    expect(customError(size(5, 5, 15))).toBeNull();
  });

  it('wants mines below cells minus nine, at least one, and sides from 5 to 40', () => {
    expect(customError(size(10, 10, 91))).not.toBeNull();
    expect(customError(size(10, 10, 90))).toBeNull();
    expect(customError(size(10, 10, 0))).not.toBeNull();
    expect(customError(size(4, 10, 5))).not.toBeNull();
    expect(customError(size(10, 41, 5))).not.toBeNull();
    expect(customError(size(10, 10.5, 5))).not.toBeNull();
    expect(customError(size(NaN, 10, 5))).not.toBeNull();
  });
});
