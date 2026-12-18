/**
 * Ulëset e mia në këtë pajisje, sipas kodit të tavolinës. Pas rifreskimit (ose rilidhjes) sekreti
 * e kthen lojtarin te ulësja e vet. Sekreti jepet vetëm nga serveri dhe s'del kurrë jashtë kësaj pajisjeje.
 */
import { SeatTicket } from './online-types';

const KEY = 'card-games-poker-seats';
/** Serveri e mbyll tavolinën shumë më herët; pas kësaj kohe sekreti s'ka më kuptim */
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

interface Stored extends SeatTicket {
  savedAt: number;
}

function read(): Stored[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    if (!Array.isArray(raw)) return [];
    const now = Date.now();
    return raw.filter(
      (s): s is Stored =>
        !!s &&
        typeof s.code === 'string' &&
        typeof s.playerId === 'string' &&
        typeof s.seatSecret === 'string' &&
        typeof s.savedAt === 'number' &&
        now - s.savedAt < MAX_AGE_MS,
    );
  } catch {
    return [];
  }
}

function write(seats: Stored[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(seats));
  } catch {
    // modaliteti privat mund ta ndalojë ruajtjen: loja vazhdon, vetëm rifreskimi s'e rikthen ulësen
  }
}

const strip = ({ code, playerId, seatSecret }: Stored): SeatTicket => ({
  code,
  playerId,
  seatSecret,
});

export function loadSeat(code: string): SeatTicket | null {
  const seat = read().find((s) => s.code === code);
  return seat ? strip(seat) : null;
}

/** Ulëset e ruajtura, më e reja e para */
export function savedSeats(): SeatTicket[] {
  return read()
    .sort((a, b) => b.savedAt - a.savedAt)
    .map(strip);
}

export function saveSeat(ticket: SeatTicket): void {
  const others = read().filter((s) => s.code !== ticket.code);
  write([...others, { ...ticket, savedAt: Date.now() }]);
}

export function forgetSeat(code: string): void {
  write(read().filter((s) => s.code !== code));
}
