import { Component, effect, inject, untracked } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { AuthService } from '../auth/auth.service';
import { AuthWidgetComponent } from '../auth/auth-widget/auth-widget.component';
import { StatsPageComponent } from '../stats/stats-page.component';
import { FriendsPageComponent } from '../friends/friends-page.component';
import { FriendsService } from '../friends/friends.service';

interface GameOption {
  id: string;
  name: string;
  description: string;
  route: string;
  cornerLabel: string;   // p.sh. "4P" (si vlerë e një letre, por për numrin e lojtarëve)
  centerIcon: string;    // simboli i madh qendror i "letrës"
  accent: 'primary' | 'accent' | 'tertiary' | 'quaternary' | 'quinary' | 'senary';
  tilt: number;          // rrotullim i lehtë si letra e shpërndara në tavolinë
}

type Tab = 'games' | 'stats' | 'friends';

@Component({
  selector: 'app-game-selector',
  standalone: true,
  imports: [CommonModule, AuthWidgetComponent, StatsPageComponent, FriendsPageComponent],
  templateUrl: './game-selector.component.html',
  styleUrls: ['./game-selector.component.css'],
})
export class GameSelectorComponent {

  activeTab: Tab = 'games';

  // Shto këtu çdo lojë të re: cornerLabel si "vlera" e letrës, centerIcon si simboli i saj.
  games: GameOption[] = [
    {
      id: 'pesekatesh',
      name: 'Pesëkatësh',
      description: 'Lojë klasike me 5 kate, plus Shtatat.',
      route: '/pesekatesh',
      cornerLabel: '4P',
      centerIcon: '♠',
      accent: 'primary',
      tilt: -4,
    },
    {
      id: 'peseqindsh',
      name: 'Peseqindsh',
      description: 'Lojë klasike — deri në 500 pikë.',
      route: '/peseqindsh',
      cornerLabel: '2P',
      centerIcon: '♦',
      accent: 'accent',
      tilt: 4,
    },
    {
      id: 'derr',
      name: 'Derri në Dorë',
      description: 'Tërhiq letra nga fqinji — kush mbetet i fundit, humbet.',
      route: '/derr',
      cornerLabel: '4P',
      centerIcon: '♣',
      accent: 'tertiary',
      tilt: -2,
    },
    {
      id: 'sudoku',
      name: 'Sudoku',
      description: 'Mbush rrjetën 9×9 — tre nivele vështirësie.',
      route: '/sudoku',
      cornerLabel: '1P',
      centerIcon: '9',
      accent: 'quaternary',
      tilt: 3,
    },
    {
      id: 'poker',
      name: 'Poker',
      description: 'Texas Hold’em kundër bot-eve — vetëm çipa virtualë.',
      route: '/poker',
      cornerLabel: '6P',
      centerIcon: '♥',
      accent: 'quinary',
      tilt: -3,
    },
    {
      id: 'minesweeper',
      name: 'Minesweeper',
      description: 'Hap qelizat pa prekur minat — katër nivele, me kohë më të mira.',
      route: '/minesweeper',
      cornerLabel: '1P',
      centerIcon: '✹',
      accent: 'senary',
      tilt: 2,
    },
  ];

  readonly friends = inject(FriendsService);

  constructor(private router: Router, public auth: AuthService) {
    // numri i kërkesave te skeda "Miqtë" ngarkohet sapo hyn (ose ndërron) përdoruesi
    effect(() => {
      const loggedIn = !!auth.username();
      untracked(() => {
        if (loggedIn) this.friends.refresh().catch(() => {});
        else {
          this.friends.clear();
          this.activeTab = 'games';
        }
      });
    });
  }

  play(game: GameOption): void {
    this.router.navigateByUrl(game.route);
  }
}
