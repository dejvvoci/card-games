/** Nivelet e Minesweeper dhe validimi i tabelës custom. */
import { boardError } from './board';

export type Level = 'beginner' | 'intermediate' | 'expert' | 'custom';
/** Nivelet që kanë kohë më të mira; Custom s'krahasohet */
export type RankedLevel = Exclude<Level, 'custom'>;

export interface BoardSize {
  rows: number;
  cols: number;
  mines: number;
}

export const RANKED_LEVELS: readonly RankedLevel[] = ['beginner', 'intermediate', 'expert'];
export const LEVELS: readonly Level[] = [...RANKED_LEVELS, 'custom'];

/** Eksperti është 30 kolona × 16 rreshta; në telefon vetëm shfaqet i rrotulluar (16 × 30) */
export const LEVEL_SIZE: Record<RankedLevel, BoardSize> = {
  beginner: { rows: 9, cols: 9, mines: 10 },
  intermediate: { rows: 16, cols: 16, mines: 40 },
  expert: { rows: 16, cols: 30, mines: 99 },
};

export const LEVEL_LABEL: Record<Level, string> = {
  beginner: 'Fillestar',
  intermediate: 'Mesatar',
  expert: 'Ekspert',
  custom: 'Custom',
};

export const MIN_SIDE = 5;
export const MAX_SIDE = 40;

export const DEFAULT_CUSTOM: BoardSize = { rows: 12, cols: 12, mines: 20 };

export const isRanked = (level: Level): level is RankedLevel => level !== 'custom';

/** Mesazhi i gabimit për një tabelë custom; null kur është e vlefshme */
export function customError({ rows, cols, mines }: BoardSize): string | null {
  const side = (n: number) => Number.isInteger(n) && n >= MIN_SIDE && n <= MAX_SIDE;
  if (!side(rows) || !side(cols)) {
    return `Rreshtat dhe kolonat duhet të jenë numra të plotë nga ${MIN_SIDE} deri në ${MAX_SIDE}.`;
  }
  return boardError(rows, cols, mines);
}
