/** Si duket çdo qelizë: lloji për stilin dhe teksti për lexuesit e ekranit. */
import { Board } from '../../engine/board';

export type CellKind =
  'closed' | 'flag' | 'question' | 'empty' | 'number' | 'mine' | 'exploded' | 'wrong';

export interface CellView {
  /** Indeksi në tabelën logjike, jo pozicioni në ekran */
  index: number;
  kind: CellKind;
  /** Numri i minave përreth, për qelizat e hapura */
  number: number;
  label: string;
}

/** Pas humbjes shfaqen minat e mbetura dhe flamujt e gabuar */
export function cellKind(board: Board, i: number): CellKind {
  const state = board.cells[i];
  if (board.exploded !== null) {
    if (i === board.exploded) return 'exploded';
    if (board.mine[i] && state !== 'flag') return 'mine';
    if (!board.mine[i] && state === 'flag') return 'wrong';
  }
  if (state === 'open') return board.adjacent[i] > 0 ? 'number' : 'empty';
  return state === 'closed' ? 'closed' : state;
}

function describe(kind: CellKind, count: number): string {
  switch (kind) {
    case 'closed':
      return 'e mbyllur';
    case 'flag':
      return 'e mbyllur, me flamur';
    case 'question':
      return 'e mbyllur, me pikëpyetje';
    case 'empty':
      return 'e hapur, bosh';
    case 'number':
      return `e hapur, ${count} ${count === 1 ? 'minë' : 'mina'} përreth`;
    case 'mine':
      return 'mina';
    case 'exploded':
      return 'mina e shkelur';
    case 'wrong':
      return 'flamur i gabuar';
  }
}

/** Kur tabela është më e gjerë se e lartë dhe ekrani është portret, shfaqet e rrotulluar (rreshtat ↔ kolonat) */
export const isTransposed = (board: Pick<Board, 'rows' | 'cols'>, portrait: boolean): boolean =>
  portrait && board.cols > board.rows;

/**
 * Qelizat siç duken në ekran, rresht pas rreshti. Rrotullimi është vetëm pamje: logjika dhe seed-i
 * mbeten njësoj, ndaj e njëjta tabelë del në çdo pajisje. Etiketat flasin për pozicionin që sheh lojtari.
 */
export function buildRows(board: Board, portrait: boolean): CellView[][] {
  const transposed = isTransposed(board, portrait);
  const height = transposed ? board.cols : board.rows;
  const width = transposed ? board.rows : board.cols;

  return Array.from({ length: height }, (_, dr) =>
    Array.from({ length: width }, (_, dc): CellView => {
      const r = transposed ? dc : dr;
      const c = transposed ? dr : dc;
      const index = r * board.cols + c;
      const kind = cellKind(board, index);
      const number = board.adjacent[index];
      return {
        index,
        kind,
        number,
        label: `Rreshti ${dr + 1}, kolona ${dc + 1}, ${describe(kind, number)}`,
      };
    }),
  );
}
