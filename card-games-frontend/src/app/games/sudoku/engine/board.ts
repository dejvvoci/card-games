/** Rrjeta si varg me 81 vlera (rresht pas rreshti); 0 = qelizë bosh. */
export type Board = readonly number[];

export const SIZE = 9;
export const CELLS = 81;

export const indexOf = (r: number, c: number): number => r * SIZE + c;
export const rowOf = (i: number): number => Math.floor(i / SIZE);
export const colOf = (i: number): number => i % SIZE;
export const boxOf = (i: number): number => Math.floor(rowOf(i) / 3) * 3 + Math.floor(colOf(i) / 3);

/** Për çdo qelizë: 20 qelizat në të njëjtin rresht, kolonë ose kuti */
export const PEERS: readonly (readonly number[])[] = Array.from({ length: CELLS }, (_, i) =>
  Array.from({ length: CELLS }, (_, j) => j).filter(
    (j) => j !== i && (rowOf(i) === rowOf(j) || colOf(i) === colOf(j) || boxOf(i) === boxOf(j)),
  ),
);

/** A lejohet v te (r, c) sipas rregullave? (vlera aktuale e vetë qelizës nuk merret parasysh) */
export function isValidMove(board: Board, r: number, c: number, v: number): boolean {
  if (!Number.isInteger(v) || v < 1 || v > SIZE) return false;
  return PEERS[indexOf(r, c)].every((j) => board[j] !== v);
}

/** Qelizat që kanë të njëjtin numër me një fqinj të tyre */
export function findConflicts(board: Board): Set<number> {
  const conflicts = new Set<number>();
  for (let i = 0; i < CELLS; i++) {
    if (board[i] && PEERS[i].some((j) => board[j] === board[i])) conflicts.add(i);
  }
  return conflicts;
}

export function isComplete(board: Board): boolean {
  return board.length === CELLS && board.every((v) => v >= 1 && v <= SIZE) && findConflicts(board).size === 0;
}
