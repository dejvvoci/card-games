import { Board, CELLS, boxOf, colOf, findConflicts, rowOf } from './board';
import { Rng, shuffle } from './rng';

const ALL = 0b1111111110; // bitet 1..9

/**
 * Backtracking me bitmask + zgjedhje e qelizës me më pak kandidatë (MRV).
 * `onSolution` kthen true për ta ndalur kërkimin. Me `rng`, kandidatët provohen në rend të rastësishëm.
 */
function search(board: Board, onSolution: (solution: number[]) => boolean, rng?: Rng): void {
  if (findConflicts(board).size > 0) return;

  const cells = [...board];
  const rows = new Array<number>(9).fill(0);
  const cols = new Array<number>(9).fill(0);
  const boxes = new Array<number>(9).fill(0);
  const mark = (i: number, bit: number) => {
    rows[rowOf(i)] ^= bit;
    cols[colOf(i)] ^= bit;
    boxes[boxOf(i)] ^= bit;
  };
  for (let i = 0; i < CELLS; i++) if (cells[i]) mark(i, 1 << cells[i]);

  const step = (): boolean => {
    let best = -1;
    let bestMask = 0;
    let bestCount = 10;
    for (let i = 0; i < CELLS && bestCount > 1; i++) {
      if (cells[i]) continue;
      const mask = ALL & ~(rows[rowOf(i)] | cols[colOf(i)] | boxes[boxOf(i)]);
      let count = 0;
      for (let m = mask; m; m &= m - 1) count++;
      if (count === 0) return false;
      if (count < bestCount) {
        best = i;
        bestMask = mask;
        bestCount = count;
      }
    }
    if (best === -1) return onSolution([...cells]);

    let values: number[] = [];
    for (let v = 1; v <= 9; v++) if (bestMask & (1 << v)) values.push(v);
    if (rng) values = shuffle(values, rng);

    for (const v of values) {
      cells[best] = v;
      mark(best, 1 << v);
      const stop = step();
      mark(best, 1 << v);
      cells[best] = 0;
      if (stop) return true;
    }
    return false;
  };

  step();
}

/** Zgjidhja e parë e gjetur, ose null nëse s'ka */
export function solve(board: Board, rng?: Rng): number[] | null {
  let found: number[] | null = null;
  search(
    board,
    (solution) => {
      found = solution;
      return true;
    },
    rng,
  );
  return found;
}

/** Numëron zgjidhjet dhe ndalon sapo arrin `limit` */
export function countSolutions(board: Board, limit = 2): number {
  let count = 0;
  search(board, () => ++count >= limit);
  return count;
}
