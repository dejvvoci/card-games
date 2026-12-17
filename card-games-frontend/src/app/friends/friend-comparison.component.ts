import { Component, computed, input } from '@angular/core';
import { LEVEL_LABEL, RANKED_LEVELS } from '../games/minesweeper/engine/levels';
import { DIFFICULTIES, DIFFICULTY_LABEL } from '../games/sudoku/engine/difficulty';
import { formatTime } from '../games/sudoku/format-time';
import { Comparison, PlayerStats } from './friends.service';

interface Row {
  label: string;
  me: string;
  friend: string;
  /** Kush është më mirë në këtë rresht; null kur s'krahasohet ose janë baraz */
  best: 'me' | 'friend' | null;
}

const CARD_GAMES = [
  { key: 'PESEKATESH', label: 'Pesëkatësh', players: 4 },
  { key: 'PESEQINDSH', label: 'Peseqindsh', players: 2 },
  { key: 'DERR', label: 'Derri në Dorë', players: 4 },
] as const;

/** higherWins = false për kohët; null = mungon vlera */
function row(
  label: string,
  me: number | null,
  friend: number | null,
  compare: 'higher' | 'lower' | 'none',
  format: (value: number) => string = String,
): Row {
  const text = (value: number | null) => (value === null ? '—' : format(value));
  let best: Row['best'] = null;
  if (compare !== 'none' && me !== friend) {
    if (me === null) best = 'friend';
    else if (friend === null) best = 'me';
    else best = (compare === 'higher' ? me > friend : me < friend) ? 'me' : 'friend';
  }
  return { label, me: text(me), friend: text(friend), best };
}

function cardRows(me: PlayerStats, friend: PlayerStats, key: keyof PlayerStats['games'], players: number): Row[] {
  const a = me.games[key];
  const b = friend.games[key];
  const rate = (wins: number, played: number) => (played ? Math.round((100 * wins) / played) : null);
  const rows = [
    row('Ndeshje', a.gamesPlayed, b.gamesPlayed, 'none'),
    row('Vend i 1-rë', a.wins, b.wins, 'higher'),
    row('% fitoreve', rate(a.wins, a.gamesPlayed), rate(b.wins, b.gamesPlayed), 'higher', (v) => `${v}%`),
    row('Vend i 2-të', a.second, b.second, 'none'),
  ];
  if (players > 2) {
    rows.push(row('Vend i 3-të', a.third, b.third, 'none'), row('Vend i 4-t', a.fourth, b.fourth, 'none'));
  }
  return rows;
}

function pokerRows(me: PlayerStats, friend: PlayerStats): Row[] {
  const a = me.poker;
  const b = friend.poker;
  if (!a || !b) return [];
  const rate = (won: number, played: number) => (played ? Math.round((100 * won) / played) : null);
  return [
    row('Duar të luajtura', a.handsPlayed, b.handsPlayed, 'none'),
    row('Duar të fituara', a.handsWon, b.handsWon, 'higher'),
    row('% fitoreve', rate(a.handsWon, a.handsPlayed), rate(b.handsWon, b.handsPlayed), 'higher', (v) => `${v}%`),
    // shuma varet nga çipat fillestare që zgjedh secili, ndaj s'shënohet se kush është "më mirë"
    row('Pot-i më i madh', a.biggestPot, b.biggestPot, 'none'),
  ];
}

/** Mungon (rreshtat nuk shfaqen) derisa backend-i i ri të jetë vendosur */
function minesweeperRows(me: PlayerStats, friend: PlayerStats): Row[] {
  const a = me.minesweeper;
  const b = friend.minesweeper;
  if (!a || !b) return [];
  return RANKED_LEVELS.flatMap((level) => [
    row(`${LEVEL_LABEL[level]}: të fituara`, a[level].solved, b[level].solved, 'higher'),
    row(`${LEVEL_LABEL[level]}: koha më e mirë`, a[level].bestTimeMs, b[level].bestTimeMs, 'lower', formatTime),
  ]);
}

@Component({
  selector: 'app-friend-comparison',
  standalone: true,
  template: `
    @for (section of sections(); track section.title) {
      <table>
        <caption>{{ section.title }}</caption>
        <thead>
          <tr>
            <td></td>
            <th scope="col">Ti</th>
            <th scope="col">{{ data().username }}</th>
          </tr>
        </thead>
        <tbody>
          @for (r of section.rows; track r.label) {
            <tr>
              <th scope="row">{{ r.label }}</th>
              <td [class.best]="r.best === 'me'">
                {{ r.me }}@if (r.best === 'me') {<span class="star" aria-label="më mirë">★</span>}
              </td>
              <td [class.best]="r.best === 'friend'">
                {{ r.friend }}@if (r.best === 'friend') {<span class="star" aria-label="më mirë">★</span>}
              </td>
            </tr>
          }
        </tbody>
      </table>
    }
  `,
  styles: [`
    :host { display: flex; flex-direction: column; gap: 14px; }
    table {
      width: 100%;
      table-layout: fixed;
      border-collapse: separate;
      border-spacing: 0;
      background: var(--color-surface);
      border: 1.5px solid var(--color-border-strong);
      border-radius: var(--radius-md);
      font-size: 13px;
    }
    caption {
      caption-side: top;
      text-align: left;
      font-family: var(--font-display);
      font-weight: var(--weight-semibold);
      font-size: 16px;
      color: var(--color-primary-deep);
      padding: 0 0 6px;
    }
    th, td { padding: 7px 10px; text-align: center; overflow-wrap: anywhere; }
    thead th { font-size: 12px; color: var(--color-text-muted); }
    tbody th { text-align: left; font-weight: var(--weight-regular); color: var(--color-text-muted); }
    tbody th, tbody td { border-top: 1px solid var(--color-border-strong); }
    td.best { font-weight: var(--weight-semibold); color: var(--color-primary-deep); }
    .star { margin-left: 4px; color: var(--color-accent-deep); }
  `],
})
export class FriendComparisonComponent {
  readonly data = input.required<Comparison>();

  readonly sections = computed(() => {
    const { me, friend } = this.data();
    const cards = CARD_GAMES.map((g) => ({ title: g.label, rows: cardRows(me, friend, g.key, g.players) }));
    const sudoku = DIFFICULTIES.flatMap((level) => [
      row(`${DIFFICULTY_LABEL[level]}: të zgjidhura`, me.sudoku[level].solved, friend.sudoku[level].solved, 'higher'),
      row(
        `${DIFFICULTY_LABEL[level]}: koha më e mirë`,
        me.sudoku[level].bestTimeMs,
        friend.sudoku[level].bestTimeMs,
        'lower',
        formatTime,
      ),
    ]);
    const poker = pokerRows(me, friend);
    const minesweeper = minesweeperRows(me, friend);
    return [
      ...cards,
      { title: 'Sudoku', rows: sudoku },
      ...(poker.length ? [{ title: 'Poker', rows: poker }] : []),
      ...(minesweeper.length ? [{ title: 'Minesweeper', rows: minesweeper }] : []),
    ];
  });
}
