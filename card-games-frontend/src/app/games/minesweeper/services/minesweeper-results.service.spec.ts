import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MinesweeperResultsService } from './minesweeper-results.service';

const win = (clientId: string) => ({ clientId, level: 'beginner' as const, timeMs: 41_000 });
const pending = () =>
  JSON.parse(localStorage.getItem('card-games-minesweeper-pending:ana') ?? '[]');

describe('MinesweeperResultsService', () => {
  let service: MinesweeperResultsService;
  let http: HttpTestingController;

  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('card-games-auth', JSON.stringify({ token: 'tok', username: 'ana' }));
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(MinesweeperResultsService);
    http = TestBed.inject(HttpTestingController);
  });

  const nextPost = () => http.expectOne((r) => r.url.endsWith('/minesweeper/results'));

  it('sends a win with the login token and forgets it once the server has it', async () => {
    const done = service.submit('ana', win('a'));
    const request = nextPost();
    expect(request.request.method).toBe('POST');
    expect(request.request.headers.get('Authorization')).toBe('Bearer tok');
    expect(request.request.body).toEqual(win('a'));
    expect(pending()).toHaveLength(1);

    request.flush({});
    expect(await done).toBe(true);
    expect(pending()).toEqual([]);
  });

  it('keeps the result when the server is down and sends it later', async () => {
    const first = service.submit('ana', win('a'));
    nextPost().flush('gabim', { status: 500, statusText: 'Server Error' });
    expect(await first).toBe(false);
    expect(pending()).toHaveLength(1);

    const retry = service.flush('ana');
    nextPost().flush({});
    expect(await retry).toBe(true);
    expect(pending()).toEqual([]);
  });

  it('sends several waiting results one after another, in order', async () => {
    const first = service.submit('ana', win('a'));
    nextPost().flush('gabim', { status: 0, statusText: 'offline' });
    await first;
    const second = service.submit('ana', win('b'));

    nextPost().flush({});
    await Promise.resolve();
    await Promise.resolve();
    const request = nextPost();
    expect(request.request.body.clientId).toBe('b');
    request.flush({});
    expect(await second).toBe(true);
  });

  it('drops a result the server rejects as invalid instead of retrying it forever', async () => {
    const done = service.submit('ana', win('a'));
    nextPost().flush('nuk vlen', { status: 400, statusText: 'Bad Request' });
    expect(await done).toBe(true);
    expect(pending()).toEqual([]);
  });

  it('uses one request when flushed twice at the same time', async () => {
    const a = service.submit('ana', win('a'));
    const b = service.flush('ana');
    nextPost().flush({});
    expect(await a).toBe(true);
    expect(await b).toBe(true);
  });

  it('does not try to send while logged out, but keeps the result', async () => {
    localStorage.removeItem('card-games-auth');
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const loggedOut = TestBed.inject(MinesweeperResultsService);

    expect(await loggedOut.submit('ana', win('a'))).toBe(false);
    TestBed.inject(HttpTestingController).expectNone((r) => r.url.endsWith('/minesweeper/results'));
    expect(pending()).toHaveLength(1);
  });

  it('reads the best times', async () => {
    const stats = service.getStats();
    const request = http.expectOne((r) => r.url.endsWith('/minesweeper/stats'));
    expect(request.request.headers.get('Authorization')).toBe('Bearer tok');
    const body = { beginner: { solved: 3, bestTimeMs: 21_000 } };
    request.flush(body);
    expect(await stats).toEqual(body);
  });
});
