/** Gjendja e një loje Sudoku si funksione të pastra: çdo veprim kthen një objekt të ri. */
import { CELLS, PEERS, colOf, isComplete, isValidMove, rowOf } from '../engine/board';
import { Difficulty, generate } from '../engine/generator';

export interface Snapshot {
  values: number[];
  /** Shënimet e çdo qelize si bitmask (biti v = kandidati v) */
  notes: number[];
}

export interface SudokuGame extends Snapshot {
  id: string;
  difficulty: Difficulty;
  seed: number;
  puzzle: number[];
  solution: number[];
  undo: Snapshot[];
  redo: Snapshot[];
  elapsedMs: number;
  mistakes: number;
  hints: number;
  completed: boolean;
}

const HISTORY_LIMIT = 200;

export function newGame(difficulty: Difficulty, seed?: number): SudokuGame {
  const { puzzle, solution, seed: usedSeed } = generate(difficulty, seed);
  return {
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`,
    difficulty,
    seed: usedSeed,
    puzzle,
    solution,
    values: [...puzzle],
    notes: new Array<number>(CELLS).fill(0),
    undo: [],
    redo: [],
    elapsedMs: 0,
    mistakes: 0,
    hints: 0,
    completed: false,
  };
}

export const isGiven = (game: SudokuGame, i: number): boolean => game.puzzle[i] !== 0;

export function noteValues(mask: number): number[] {
  return [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((v) => mask & (1 << v));
}

const canEdit = (game: SudokuGame, i: number): boolean => !game.completed && !isGiven(game, i);

function commit(game: SudokuGame, values: number[], notes: number[]): SudokuGame {
  return {
    ...game,
    values,
    notes,
    undo: [...game.undo, { values: game.values, notes: game.notes }].slice(-HISTORY_LIMIT),
    redo: [],
    completed: isComplete(values),
  };
}

/** Vendos numrin dhe fshin shënimin e njëjtë nga rreshti, kolona dhe kutia */
function place(game: SudokuGame, i: number, v: number): SudokuGame {
  const values = [...game.values];
  const notes = [...game.notes];
  values[i] = v;
  notes[i] = 0;
  for (const j of PEERS[i]) notes[j] &= ~(1 << v);
  return commit(game, values, notes);
}

export function setValue(game: SudokuGame, i: number, v: number): SudokuGame {
  if (!canEdit(game, i) || game.values[i] === v) return game;
  // Gabim = vendosje që bie ndesh me rregullat (jo krahasim me zgjidhjen, që të mos zbulohet përgjigjja)
  const mistake = !isValidMove(game.values, rowOf(i), colOf(i), v);
  return { ...place(game, i, v), mistakes: game.mistakes + (mistake ? 1 : 0) };
}

export function toggleNote(game: SudokuGame, i: number, v: number): SudokuGame {
  if (!canEdit(game, i) || game.values[i]) return game;
  const notes = [...game.notes];
  notes[i] ^= 1 << v;
  return commit(game, game.values, notes);
}

export function erase(game: SudokuGame, i: number): SudokuGame {
  if (!canEdit(game, i) || (!game.values[i] && !game.notes[i])) return game;
  const values = [...game.values];
  const notes = [...game.notes];
  values[i] = 0;
  notes[i] = 0;
  return commit(game, values, notes);
}

export function undo(game: SudokuGame): SudokuGame {
  const previous = game.undo.at(-1);
  if (!previous || game.completed) return game;
  return {
    ...game,
    ...previous,
    undo: game.undo.slice(0, -1),
    redo: [...game.redo, { values: game.values, notes: game.notes }],
  };
}

export function redo(game: SudokuGame): SudokuGame {
  const next = game.redo.at(-1);
  if (!next || game.completed) return game;
  return {
    ...game,
    ...next,
    undo: [...game.undo, { values: game.values, notes: game.notes }],
    redo: game.redo.slice(0, -1),
  };
}

/** Zbulon qelizën e zgjedhur, ose të parën bosh/të gabuar. Kthen edhe qelizën e zbuluar. */
export function hint(game: SudokuGame, selected: number | null): { game: SudokuGame; index: number | null } {
  if (game.completed) return { game, index: null };
  const needsHelp = (i: number) => !isGiven(game, i) && game.values[i] !== game.solution[i];
  const index =
    selected !== null && needsHelp(selected) ? selected : game.values.findIndex((_, i) => needsHelp(i));
  if (index < 0) return { game, index: null };
  return { game: { ...place(game, index, game.solution[index]), hints: game.hints + 1 }, index };
}

/** Kthen rrjetën në fillim. Koha dhe hint-et mbeten, që koha më e mirë të jetë e ndershme. */
export function restart(game: SudokuGame): SudokuGame {
  return {
    ...game,
    values: [...game.puzzle],
    notes: new Array<number>(CELLS).fill(0),
    undo: [],
    redo: [],
    mistakes: 0,
    completed: false,
  };
}
