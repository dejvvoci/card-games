import { Component, ElementRef, computed, inject, input, output, signal } from '@angular/core';
import { CellView } from './cell-view';
import { NUMBER_COLORS } from './palette';

/** Sa zgjat prekja para se të bëhet flamur */
export const LONG_PRESS_MS = 350;
/** Sa mund të lëvizë gishti pa u quajtur scroll (px) */
const MOVE_TOLERANCE = 10;

const ARROWS: Record<string, [number, number]> = {
  arrowup: [-1, 0],
  arrowdown: [1, 0],
  arrowleft: [0, -1],
  arrowright: [0, 1],
};

/**
 * Tabela siç duket në ekran. Një dëgjues i vetëm për gjithë tabelën (jo një për qelizë):
 * klik i majtë hap, klik i djathtë ose prekje e gjatë vë flamur, tastiera lëviz dhe vë flamur.
 */
@Component({
  selector: 'app-minesweeper-grid',
  standalone: true,
  templateUrl: './minesweeper-grid.component.html',
  styleUrls: ['./minesweeper-grid.component.css'],
})
export class MinesweeperGridComponent {
  readonly rows = input.required<CellView[][]>();
  /** Shumëzuesi i madhësisë bazë të qelizës */
  readonly zoom = input(1);
  /** Klik, tap ose Enter/Space mbi një qelizë (indeksi logjik) */
  readonly pressed = output<number>();
  /** Klik i djathtë, prekje e gjatë ose tasti F */
  readonly flagged = output<number>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly active = signal(0);

  /** Qeliza që merr fokusin e tastierës (roving tabindex) */
  readonly tabbable = computed(() => {
    const rows = this.rows();
    const count = rows.length * (rows[0]?.length ?? 0);
    return this.active() < count ? this.active() : 0;
  });

  readonly cssVars = computed(() => ({
    '--cols': this.rows()[0]?.length ?? 1,
    '--rows': this.rows().length || 1,
    '--zoom': this.zoom(),
    ...Object.fromEntries(NUMBER_COLORS.slice(1).map((color, i) => [`--n${i + 1}`, color])),
  }));

  private press: { x: number; y: number; timer: ReturnType<typeof setTimeout> } | null = null;
  /** Pas një prekjeje të gjatë, "click"-u që vjen me lëshimin e gishtit nuk duhet të hapë qelizën */
  private swallowClick = false;
  private lastPointer = 'mouse';

  private cellOf(event: Event): number | null {
    const cell = (event.target as Element | null)?.closest?.('[data-index]');
    return cell ? Number(cell.getAttribute('data-index')) : null;
  }

  onPointerDown(event: PointerEvent): void {
    this.lastPointer = event.pointerType;
    this.swallowClick = false;
    this.cancelPress();
    const index = this.cellOf(event);
    if (event.pointerType !== 'touch' || index === null) return;

    const timer = setTimeout(() => {
      this.press = null;
      this.swallowClick = true;
      this.active.set(index);
      navigator.vibrate?.(15);
      this.flagged.emit(index);
    }, LONG_PRESS_MS);
    this.press = { x: event.clientX, y: event.clientY, timer };
  }

  onPointerMove(event: PointerEvent): void {
    if (!this.press) return;
    const moved = Math.hypot(event.clientX - this.press.x, event.clientY - this.press.y);
    if (moved > MOVE_TOLERANCE) this.cancelPress();
  }

  cancelPress(): void {
    if (this.press) clearTimeout(this.press.timer);
    this.press = null;
  }

  onClick(event: MouseEvent): void {
    if (this.swallowClick) {
      this.swallowClick = false;
      return;
    }
    const index = this.cellOf(event);
    if (index === null) return;
    this.active.set(index);
    this.pressed.emit(index);
  }

  /** Menuja e shfletuesit nuk del kurrë mbi tabelë; klik i djathtë me mi = flamur */
  onContextMenu(event: MouseEvent): void {
    event.preventDefault();
    // te telefonat, prekja e gjatë sjell edhe "contextmenu", por flamurin e ka vënë tashmë timer-i
    if (this.lastPointer === 'touch') return;
    const index = this.cellOf(event);
    if (index === null) return;
    this.active.set(index);
    this.flagged.emit(index);
  }

  onKeydown(event: KeyboardEvent): void {
    const index = this.cellOf(event);
    if (index === null || event.ctrlKey || event.metaKey || event.altKey) return;
    const key = event.key.toLowerCase();

    if (key === 'f') {
      event.preventDefault();
      this.active.set(index);
      this.flagged.emit(index);
      return;
    }
    const step = ARROWS[key];
    if (!step) return;
    event.preventDefault();

    const here = (event.target as HTMLElement).closest<HTMLElement>('[data-index]')!;
    const r = Number(here.dataset['r']) + step[0];
    const c = Number(here.dataset['c']) + step[1];
    const next = this.host.nativeElement.querySelector<HTMLElement>(
      `[data-r="${r}"][data-c="${c}"]`,
    );
    if (next) {
      this.active.set(Number(next.dataset['index']));
      next.focus();
    }
  }
}
