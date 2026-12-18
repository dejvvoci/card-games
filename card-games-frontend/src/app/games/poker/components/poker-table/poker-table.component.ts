import { Component, computed, input } from '@angular/core';
import { Card } from '../../../../models/card.model';
import { PublicPlayer, PublicState } from '../../engine/types';
import { SeatInfo, SeatTimer, clock } from '../../online/online-view';
import { categoryName } from '../../state/hand-text';
import { POSITION, STREET_NAME, TABLE_TEXT, TERMS, formatChips } from '../../state/poker-terms';
import { displayName, potName } from '../../state/poker-text';
import { PokerCardComponent } from '../poker-card/poker-card.component';

type Point = [x: number, y: number];

/** Vendet rreth tavolinës në %, sipas numrit të lojtarëve; e para është imja, pastaj në drejtim orar */
const WIDE: Record<number, Point[]> = {
  2: [
    [50, 86],
    [50, 13],
  ],
  3: [
    [50, 86],
    [13, 28],
    [87, 28],
  ],
  4: [
    [50, 86],
    [10, 50],
    [50, 13],
    [90, 50],
  ],
  5: [
    [50, 86],
    [11, 64],
    [27, 15],
    [73, 15],
    [89, 64],
  ],
  6: [
    [50, 86],
    [12, 70],
    [12, 27],
    [50, 13],
    [88, 27],
    [88, 70],
  ],
};
const TALL: Record<number, Point[]> = {
  2: [
    [50, 87],
    [50, 11],
  ],
  3: [
    [50, 87],
    [18, 24],
    [82, 24],
  ],
  4: [
    [50, 87],
    [16, 25],
    [50, 11],
    [84, 25],
  ],
  5: [
    [50, 87],
    [16, 73],
    [22, 20],
    [78, 20],
    [84, 73],
  ],
  6: [
    [50, 87],
    [16, 73],
    [16, 24],
    [50, 11],
    [84, 24],
    [84, 73],
  ],
};

interface Badge {
  code: string;
  name: string;
}

interface SeatView {
  player: PublicPlayer;
  /** Emri që shfaqet; unë jam gjithmonë "You" */
  name: string;
  wide: Point;
  tall: Point;
  badges: Badge[];
  status: string;
  /** Vetëm online: koha që i mbetet ulëses që ka radhën */
  timer: SeatTimer | null;
  active: boolean;
  winner: boolean;
}

@Component({
  selector: 'app-poker-table',
  standalone: true,
  imports: [PokerCardComponent],
  templateUrl: './poker-table.component.html',
  styleUrls: ['./poker-table.component.css'],
})
export class PokerTableComponent {
  readonly view = input.required<PublicState>();
  /** Letrat e dorës fituese që theksohen; null gjatë lojës */
  readonly highlight = input<readonly Card[] | null>(null);
  /** Vetëm online: statuse dhe kohëmatës shtesë sipas id-së së lojtarit */
  readonly seatInfo = input<Record<string, SeatInfo>>({});

  readonly terms = TERMS;
  readonly text = TABLE_TEXT;
  readonly fmt = formatChips;
  readonly clock = clock;

  readonly streetName = computed(() => {
    const { street, result } = this.view();
    return STREET_NAME[street === 'HAND_END' && result?.showdown ? 'SHOWDOWN' : street];
  });
  readonly total = computed(() => this.view().players.reduce((sum, p) => sum + p.committed, 0));
  readonly pots = computed(() => {
    const { pots } = this.view();
    return pots.map((p, i) => ({ name: potName(i, pots.length), amount: p.amount }));
  });
  /** Vendet bosh për letrat që s'kanë dalë ende */
  readonly slots = computed(() => Array.from({ length: 5 - this.view().board.length }));

  readonly seats = computed<SeatView[]>(() => {
    const view = this.view();
    const n = view.players.length;
    const mine = view.players.findIndex((p) => p.id === view.viewerId);
    const winners = new Set(view.result?.pots.flatMap((p) => p.winners));
    const info = this.seatInfo();
    return view.players.map((player, seat) => {
      const place = (seat - mine + n) % n;
      const extra = info[player.id];
      return {
        player,
        name: displayName(player.id, player.name, view.viewerId),
        wide: WIDE[n][place],
        tall: TALL[n][place],
        badges: this.badges(view, seat),
        status: extra?.status ?? this.status(view, player, seat),
        timer: extra?.timer ?? null,
        active: view.toAct === seat,
        winner: winners.has(player.id),
      };
    });
  });

  isWinning(card: Card): boolean {
    return !!this.highlight()?.some((c) => c.rank === card.rank && c.suit === card.suit);
  }

  /** Dealer (D), Small Blind (SB), Big Blind (BB) */
  private badges(view: PublicState, seat: number): Badge[] {
    const badges: Badge[] = [];
    if (seat === view.button) badges.push(POSITION.dealer);
    if (seat === view.smallBlindSeat) badges.push(POSITION.smallBlind);
    if (seat === view.bigBlindSeat) badges.push(POSITION.bigBlind);
    return badges;
  }

  private status(view: PublicState, player: PublicPlayer, seat: number): string {
    if (!player.inHand) return TERMS.eliminated;
    if (player.folded) return TABLE_TEXT.folded;
    const shown = view.result?.hands[player.id];
    // te pllaka vetëm kategoria; përshkrimi i plotë del te rezultati i dorës
    if (shown) return categoryName(shown);
    if (view.toAct === seat && !player.isHuman) return TABLE_TEXT.thinkingStatus;
    return player.allIn ? TERMS.allIn : '';
  }
}
