import { Component, computed, input } from '@angular/core';
import { Card } from '../../../../models/card.model';
import { PublicPlayer, PublicState } from '../../engine/types';
import { STREET_NAME, potName } from '../../state/poker-text';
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

interface SeatView {
  player: PublicPlayer;
  wide: Point;
  tall: Point;
  badges: string[];
  status: string;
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

  readonly streetName = computed(() => STREET_NAME[this.view().street]);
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
    return view.players.map((player, seat) => {
      const place = (seat - mine + n) % n;
      return {
        player,
        wide: WIDE[n][place],
        tall: TALL[n][place],
        badges: [
          seat === view.button ? 'D' : '',
          seat === view.smallBlindSeat ? 'SB' : '',
          seat === view.bigBlindSeat ? 'BB' : '',
        ].filter(Boolean),
        status: this.status(view, player, seat),
        active: view.toAct === seat,
        winner: winners.has(player.id),
      };
    });
  });

  isWinning(card: Card): boolean {
    return !!this.highlight()?.some((c) => c.rank === card.rank && c.suit === card.suit);
  }

  private status(view: PublicState, player: PublicPlayer, seat: number): string {
    if (!player.inHand) return 'Jashtë loje';
    if (player.folded) return 'Hoqi dorë';
    const shown = view.result?.hands[player.id];
    if (shown) return shown.name;
    if (view.toAct === seat && !player.isHuman) return 'po mendon…';
    return player.allIn ? 'All-in' : '';
  }
}
