/**
 * Motori i Minesweeper: funksione të pastra mbi një tabelë të sheshtë (indeksi = rresht * kolona + kolonë).
 * Çdo veprim kthen një tabelë të re; kur s'ka çfarë të ndryshojë kthen vetë tabelën e dhënë.
 * Hapja e zonave bëhet me radhë (BFS), jo me rekursion, që tabelat e mëdha të mos mbushin stack-un.
 */
import { createRng, randomSeed } from '../../sudoku/engine/rng';

export type CellState = 'closed' | 'open' | 'flag' | 'question';

export interface Board {
  rows: number;
  cols: number;
  mines: number;
  /** false para klikimit të parë: minat vendosen vetëm pasi dihet ku klikon lojtari */
  armed: boolean;
  /** I njëjti seed dhe i njëjti klikim i parë japin gjithmonë të njëjtën tabelë */
  seed: number;
  mine: boolean[];
  /** Sa mina ka rreth çdo qelize */
  adjacent: number[];
  cells: CellState[];
  /** Mina e shkelur, kur loja humbet */
  exploded: number | null;
}

export type BoardStatus = 'ready' | 'playing' | 'won' | 'lost';

export interface Position {
  r: number;
  c: number;
}

export const indexOf = (board: Pick<Board, 'cols'>, r: number, c: number): number =>
  r * board.cols + c;
export const rowOf = (board: Pick<Board, 'cols'>, i: number): number => Math.floor(i / board.cols);
export const colOf = (board: Pick<Board, 'cols'>, i: number): number => i % board.cols;

/** Indeksi i qelizës (r, c), ose -1 kur është jashtë tabelës */
export function cellAt(board: Pick<Board, 'rows' | 'cols'>, r: number, c: number): number {
  const inside = Number.isInteger(r) && Number.isInteger(c);
  return inside && r >= 0 && r < board.rows && c >= 0 && c < board.cols ? r * board.cols + c : -1;
}

export function neighborsOf(board: Pick<Board, 'rows' | 'cols'>, i: number): number[] {
  const r = Math.floor(i / board.cols);
  const c = i % board.cols;
  const out: number[] = [];
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      const n = cellAt(board, r + dr, c + dc);
      if ((dr !== 0 || dc !== 0) && n >= 0) out.push(n);
    }
  }
  return out;
}

/** Mesazhi i gabimit për një tabelë të pamundur; null kur është në rregull */
export function boardError(rows: number, cols: number, mines: number): string | null {
  if (![rows, cols, mines].every(Number.isInteger) || rows < 1 || cols < 1) {
    return 'Rreshtat, kolonat dhe minat duhet të jenë numra të plotë.';
  }
  const cells = rows * cols;
  if (mines < 1 || mines >= cells - 9) {
    return `Për këtë tabelë minat mund të jenë nga 1 deri në ${Math.max(0, cells - 10)}.`;
  }
  return null;
}

function emptyBoard(rows: number, cols: number, mines: number, seed: number): Board {
  const size = rows * cols;
  return {
    rows,
    cols,
    mines,
    armed: false,
    seed,
    mine: new Array<boolean>(size).fill(false),
    adjacent: new Array<number>(size).fill(0),
    cells: new Array<CellState>(size).fill('closed'),
    exploded: null,
  };
}

/** Tabelë e pa-armatosur: asnjë minë ende, vetëm flamujt që lojtari mund të vendosë para klikimit të parë */
export function blankBoard(rows: number, cols: number, mines: number, seed = randomSeed()): Board {
  const error = boardError(rows, cols, mines);
  if (error) throw new Error(error);
  return emptyBoard(rows, cols, mines, seed);
}

/** Tabelë me minat në vendet e dhëna, pa rregullin e klikimit të parë (për testet dhe për `arm`) */
export function boardWithMines(
  rows: number,
  cols: number,
  mineCells: readonly number[],
  seed = 0,
): Board {
  const unique = [...new Set(mineCells)];
  const board = emptyBoard(rows, cols, unique.length, seed);
  for (const i of unique) {
    board.mine[i] = true;
    for (const n of neighborsOf(board, i)) board.adjacent[n]++;
  }
  return { ...board, armed: true };
}

/** Vendos minat kudo, përveç qelizës së parë dhe 8 fqinjëve të saj. Flamujt e vendosur mbeten. */
export function arm(board: Board, safe: Position, seed = board.seed): Board {
  const safeCell = cellAt(board, safe.r, safe.c);
  if (safeCell < 0) throw new Error('Qeliza e parë është jashtë tabelës.');

  const protectedCells = new Set([safeCell, ...neighborsOf(board, safeCell)]);
  const candidates: number[] = [];
  for (let i = 0; i < board.mine.length; i++) if (!protectedCells.has(i)) candidates.push(i);

  // përzierje e pjesshme Fisher–Yates: mjafton të zgjidhen aq qeliza sa mina
  const rng = createRng(seed);
  for (let k = 0; k < board.mines; k++) {
    const j = k + Math.floor(rng() * (candidates.length - k));
    [candidates[k], candidates[j]] = [candidates[j], candidates[k]];
  }
  const placed = boardWithMines(board.rows, board.cols, candidates.slice(0, board.mines), seed);
  return { ...placed, cells: board.cells.slice() };
}

export function createBoard(
  rows: number,
  cols: number,
  mines: number,
  safeCell: Position,
  seed: number = randomSeed(),
): Board {
  return arm(blankBoard(rows, cols, mines, seed), safeCell, seed);
}

export function countFlags(board: Board): number {
  return board.cells.reduce((sum, state) => sum + (state === 'flag' ? 1 : 0), 0);
}

/** Numëruesi i minave: mina minus flamuj; bëhet negativ kur ka më shumë flamuj se mina */
export const minesLeft = (board: Board): number => board.mines - countFlags(board);

/** Fitore: çdo qelizë pa minë është hapur */
export function checkWin(board: Board): boolean {
  return (
    board.armed &&
    board.exploded === null &&
    board.cells.every((state, i) => board.mine[i] || state === 'open')
  );
}

export function statusOf(board: Board): BoardStatus {
  if (board.exploded !== null) return 'lost';
  if (!board.armed) return 'ready';
  return checkWin(board) ? 'won' : 'playing';
}

const isOver = (board: Board): boolean => board.exploded !== null || checkWin(board);

/** Pas fitores, minat e mbetura marrin flamur vetë */
function settle(board: Board): Board {
  if (!checkWin(board)) return board;
  return { ...board, cells: board.cells.map((state, i) => (board.mine[i] ? 'flag' : state)) };
}

/**
 * Hap qelizat e dhëna dhe, kur një qelizë s'ka mina përreth, gjithë zonën rreth saj.
 * Flamujt s'hapen kurrë; pikëpyetjet hapen si qelizat e zakonshme.
 */
function openCells(board: Board, starts: readonly number[]): Board {
  const cells = board.cells.slice();
  const queue: number[] = [];
  let exploded: number | null = null;

  for (const start of starts) {
    if (cells[start] === 'open' || cells[start] === 'flag') continue;
    if (board.mine[start]) {
      exploded ??= start;
      continue;
    }
    cells[start] = 'open';
    queue.push(start);
  }

  for (let head = 0; head < queue.length; head++) {
    const i = queue[head];
    if (board.adjacent[i] !== 0) continue;
    for (const n of neighborsOf(board, i)) {
      if (cells[n] === 'closed' || cells[n] === 'question') {
        cells[n] = 'open';
        queue.push(n);
      }
    }
  }

  const next = { ...board, cells, exploded };
  return exploded === null ? settle(next) : next;
}

export function reveal(board: Board, r: number, c: number): Board {
  const i = cellAt(board, r, c);
  if (i < 0 || !board.armed || isOver(board)) return board;
  if (board.cells[i] === 'open' || board.cells[i] === 'flag') return board;
  return openCells(board, [i]);
}

/** closed → flag → (question) → closed. Qelizat e hapura nuk shënohen. */
export function toggleFlag(board: Board, r: number, c: number, withQuestion = false): Board {
  const i = cellAt(board, r, c);
  if (i < 0 || isOver(board) || board.cells[i] === 'open') return board;
  const state = board.cells[i];
  const next: CellState =
    state === 'closed' ? 'flag' : state === 'flag' && withQuestion ? 'question' : 'closed';
  const cells = board.cells.slice();
  cells[i] = next;
  return { ...board, cells };
}

/**
 * Klik mbi një numër: kur flamujt përreth janë sa numri, hapen fqinjët e mbetur.
 * Nëse një flamur është i gabuar, hapet një minë dhe loja humbet.
 */
export function chord(board: Board, r: number, c: number): Board {
  const i = cellAt(board, r, c);
  if (i < 0 || !board.armed || isOver(board)) return board;
  if (board.cells[i] !== 'open' || board.adjacent[i] === 0) return board;

  const around = neighborsOf(board, i);
  const flags = around.filter((n) => board.cells[n] === 'flag').length;
  if (flags !== board.adjacent[i]) return board;

  const targets = around.filter(
    (n) => board.cells[n] === 'closed' || board.cells[n] === 'question',
  );
  return targets.length ? openCells(board, targets) : board;
}
