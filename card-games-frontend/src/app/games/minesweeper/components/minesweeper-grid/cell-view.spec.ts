import { boardWithMines, reveal, toggleFlag } from '../../engine/board';
import { buildRows, cellKind, isTransposed } from './cell-view';
import { NUMBER_COLORS, OPEN_CELL_BACKGROUNDS, contrast } from './palette';

describe('number colours', () => {
  it('stay readable on open cells (WCAG AA, 4.5:1) for every number', () => {
    for (let n = 1; n <= 8; n++) {
      for (const background of OPEN_CELL_BACKGROUNDS) {
        expect(
          contrast(NUMBER_COLORS[n], background),
          `numri ${n} mbi ${background}`,
        ).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('are all different, so numbers are not mixed up', () => {
    expect(new Set(NUMBER_COLORS.slice(1)).size).toBe(8);
  });

  it('computes contrast the standard way', () => {
    expect(contrast('#000000', '#FFFFFF')).toBeCloseTo(21, 0);
    expect(contrast('#777777', '#777777')).toBeCloseTo(1, 5);
  });
});

describe('cell views', () => {
  const board = boardWithMines(2, 4, [0, 7]);
  const kinds = (b = board) => b.cells.map((_, i) => cellKind(b, i));

  it('describes closed, flagged and open cells for screen readers in Albanian', () => {
    const opened = reveal(toggleFlag(board, 0, 0), 0, 1);
    const labels = buildRows(opened, false)
      .flat()
      .map((cell) => cell.label);
    expect(labels[0]).toBe('Rreshti 1, kolona 1, e mbyllur, me flamur');
    expect(labels[1]).toBe('Rreshti 1, kolona 2, e hapur, 1 minë përreth');
    expect(labels[2]).toBe('Rreshti 1, kolona 3, e mbyllur');
    expect(toggleFlag(board, 0, 1, true).cells[1]).toBe('flag');
    expect(buildRows(toggleFlag(board, 0, 2), false)[0][2].label).toBe(
      'Rreshti 1, kolona 3, e mbyllur, me flamur',
    );
    expect(buildRows(toggleFlag(toggleFlag(board, 0, 2), 0, 2, true), false)[0][2].label).toBe(
      'Rreshti 1, kolona 3, e mbyllur, me pikëpyetje',
    );
  });

  it('describes empty areas and several mines', () => {
    const open = reveal(boardWithMines(3, 3, [0, 2, 6]), 2, 2);
    expect(buildRows(open, false)[2][2].label).toBe('Rreshti 3, kolona 3, e hapur, bosh');
    const two = reveal(boardWithMines(3, 3, [0, 2, 6]), 0, 1);
    expect(buildRows(two, false)[0][1].label).toBe('Rreshti 1, kolona 2, e hapur, 2 mina përreth');
  });

  it('marks every mine and wrong flag once a mine has been stepped on', () => {
    expect(kinds()).toEqual(Array(8).fill('closed'));
    const lost = reveal(toggleFlag(board, 0, 1), 0, 0);
    // mina në 0 u shkel, flamuri në 1 është i gabuar, mina në 7 s'ishte shënuar
    const result = kinds(lost);
    expect(result[0]).toBe('exploded');
    expect(result[1]).toBe('wrong');
    expect(result[7]).toBe('mine');
    expect(result[3]).toBe('closed');
  });

  it('shows a correctly flagged mine as a flag after a loss', () => {
    const lost = reveal(toggleFlag(board, 1, 3), 0, 0);
    expect(cellKind(lost, 7)).toBe('flag');
  });

  describe('rotated for narrow portrait screens', () => {
    const wide = boardWithMines(2, 5, [0]);

    it('only rotates boards wider than tall, and only in portrait', () => {
      expect(isTransposed(wide, true)).toBe(true);
      expect(isTransposed(wide, false)).toBe(false);
      expect(isTransposed(boardWithMines(5, 2, [0]), true)).toBe(false);
      expect(isTransposed(boardWithMines(3, 3, [0]), true)).toBe(false);
    });

    it('shows the same cells, with rows and columns swapped', () => {
      const normal = buildRows(wide, false);
      const rotated = buildRows(wide, true);
      expect(normal).toHaveLength(2);
      expect(normal[0]).toHaveLength(5);
      expect(rotated).toHaveLength(5);
      expect(rotated[0]).toHaveLength(2);
      expect(
        rotated
          .flat()
          .map((c) => c.index)
          .sort((a, b) => a - b),
      ).toEqual(normal.flat().map((c) => c.index));
      // qeliza logjike (rresht 1, kolonë 4) del në rreshtin 4, kolonën 1 të ekranit
      expect(rotated[3][1].index).toBe(1 * 5 + 3);
      expect(rotated[3][1].label).toContain('Rreshti 4, kolona 2');
    });
  });
});
