export type Difficulty = 'easy' | 'medium' | 'hard';

export const DIFFICULTIES: readonly Difficulty[] = ['easy', 'medium', 'hard'];

export const DIFFICULTY_LABEL: Record<Difficulty, string> = {
  easy: 'Lehtë',
  medium: 'Mesatar',
  hard: 'Vështirë',
};

/** Numri i qelizave të dhëna [min, max] për çdo nivel */
export const CLUE_RANGE: Record<Difficulty, readonly [number, number]> = {
  easy: [36, 40],
  medium: [30, 35],
  hard: [24, 29],
};
