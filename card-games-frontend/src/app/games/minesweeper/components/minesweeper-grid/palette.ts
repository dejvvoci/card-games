/**
 * Ngjyrat e numrave 1–8, afër atyre klasike por më të errëta, që secili të ketë kontrast
 * të paktën 4.5:1 mbi qelizat e hapura (WCAG AA); kjo kontrollohet te testet.
 */
export const NUMBER_COLORS: readonly string[] = [
  '',
  '#1E3FC0', // 1 blu
  '#0B6B0B', // 2 jeshile
  '#C41A1A', // 3 e kuqe
  '#14146E', // 4 blu e errët
  '#7A1212', // 5 bordo
  '#006868', // 6 petrol
  '#211F1A', // 7 e zezë
  '#5C5C5C', // 8 gri
];

/** Sfondet e mundshme të një qelize të hapur (--color-surface dhe --color-surface-tint) */
export const OPEN_CELL_BACKGROUNDS: readonly string[] = ['#FFFDF8', '#F1EADA'];

const channel = (hex: string, from: number): number => {
  const v = parseInt(hex.slice(from, from + 2), 16) / 255;
  return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};

const luminance = (hex: string): number =>
  0.2126 * channel(hex, 1) + 0.7152 * channel(hex, 3) + 0.0722 * channel(hex, 5);

/** Raporti i kontrastit sipas WCAG, nga 1 deri në 21 */
export function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}
