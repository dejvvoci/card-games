# Poker online (me miq) — dizajni i serverit

Serveri është autoriteti i vetëm. Klienti dërgon vetëm **veprimin** (`{type:"raise", amount:600}`); serveri e
vlerëson me `validActions`, e zbaton me motorin dhe i dërgon **secilit lojtar vetëm pamjen e vet**.
Çipat janë vetëm virtualë; nuk ka bot-e online dhe nuk ka chat.

## Kodi

| Pjesa | Vendi |
|---|---|
| Motori (Texas Hold'em No-Limit), port i `card-games-frontend/.../poker/engine` | `com.pesekatesh.poker.engine` |
| Tavolina online, shërbimi, REST, WebSocket | `com.pesekatesh.poker.online` |
| Fixtures të përbashkëta Java ↔ TypeScript | `poker-fixtures/` (`node poker-fixtures/generate.js`) |

Motori TypeScript është **referenca**. `poker-fixtures/*.json` gjenerohen prej tij; `EngineParityTest` (Java) dhe
`engine-parity.spec.ts` (Angular) i kontrollojnë të dyja me të njëjtat të dhëna (846 duar, 11 skenarë hap pas hapi).
Kush ndryshon një rregull, gjeneron sërish fixtures dhe sheh menjëherë ku ndryshon tjetri.

## REST (`/api/poker/tables`)

| Kërkesa | Përshkrim |
|---|---|
| `POST /` (kërkon `Authorization: Bearer …`) | Krijon tavolinë. Body: `startingStack, smallBlind, bigBlind, maxPlayers, turnSeconds, timeBankSeconds, blindsUpEveryHands` (të gjitha opsionale). Kthen `{code, playerId, seatSecret}` dhe host-i ulet vetë. |
| `GET /{code}` | Të dhëna publike për faqen e ftesës (`phase, settings, seated, joinable, players`). Asnjë sekret. |
| `POST /{code}/join` | Mysafiri jep `{nickname, slot?}`; përdoruesi i loguar hyn me emrin e llogarisë. Kthen `{code, playerId, seatSecret}`. Përdorues i loguar që hyn sërish merr ulësjen e vet mbrapsht. |

Gabimet kthehen si `{code, message}` me status 400/401/404/409/429.
**Cilësimet:** stack 100–1 000 000 · `bigBlind × 10 ≤ stack` · 2–6 lojtarë · koha e radhës 10–120 s · time bank 0–300 s ·
blinds-up çdo 0 ose 3–50 duar. Të gjithë numrat duhet të jenë të plotë (jo `"30"`, jo `30.5`).
**Kodi i ftesës:** 10 shkronja/shifra të rastësishme (SecureRandom, pa 0/O/1/I/L). Hyrja me kod të gabuar kthen gjithmonë 404.

## WebSocket `/ws-poker` (STOMP, WebSocket nativ, pa SockJS)

1. `CONNECT` me header `seat-secret: <seatSecret>`. Pa sekret të vlefshëm klienti merr menjëherë një STOMP `ERROR` (`Access denied`) dhe lidhja mbyllet. E njëjta gjë ndodh me çdo SUBSCRIBE/SEND të palejuar.
2. `SUBSCRIBE /user/queue/poker` (e vetmja abonim e lejuar), pastaj dërgo `{"type":"sync"}` për gjendjen e parë.
3. Çdo komandë: `SEND /app/poker/command` me trup JSON (të shumtën 2 KB).
4. Çdo ~10 s dërgo `{"type":"ping"}`: pa asnjë mesazh për 25 s lidhja trajtohet si e shkëputur.

**Identiteti vjen vetëm nga lidhja** (Principal i caktuar nga serveri, i lidhur me ulësjen nga sekreti). Çdo `playerId` në
trup injorohet. Sekreti i ulëses është i ndryshëm nga `id`-ja publike e lojtarit dhe s'del kurrë në asnjë mesazh loje.

### Komandat

| `type` | Fusha | Kush / kur |
|---|---|---|
| `action` | `version`, `action:{type, amount?}` | Lojtari që ka radhën. `type` ∈ `fold, check, call, bet, raise, allIn`; `amount` vetëm për `bet`/`raise` (totali i bastit tim në raund). |
| `ready` | `ready:boolean` | Dhoma e pritjes (host-i është gjithmonë gati) |
| `move` | `slot` | Dhoma e pritjes: ndërro ulëse |
| `start` | — | Vetëm host-i, ≥ 2 lojtarë, të gjithë të lidhur dhe gati |
| `show` | — | Fituesi i një dore pa showdown, vetëm gjatë pauzës para dorës tjetër |
| `sitIn` | — | Kthehet në lojë pas "Sitting Out" |
| `leave` | — | Largohet; çipat e tij hiqen nga loja |
| `rematch` | — | Vetëm host-i, pas fundit të ndeshjes; kthen te dhoma e pritjes me të njëjtat cilësime |
| `sync` / `ping` | — | Kërko gjendjen / mbaje lidhjen gjallë |

**`version`:** çdo `snapshot` ka `version`; veprimi duhet ta kthejë atë që pa lojtari. Çdo veprim i vjetër, i përsëritur
ose jashtë radhe refuzohet (`stale_version`, `not_your_turn`) dhe klienti merr gjendjen e re. Asnjë përditësim optimist.
Kodet e gabimit: `bad_request, rate_limited, stale_version, not_your_turn, invalid_action, not_allowed, not_host,
not_ready, not_enough_players, seat_taken, full, started, nickname_taken, not_bound`.

### Mesazhet e serverit (te `/user/queue/poker`)

```jsonc
{ "type": "snapshot", "seq": 41, "version": 17,        // klienti injoron seq më të vjetër
  "phase": "LOBBY" | "PLAYING" | "FINISHED",
  "table":   { "code", "settings", "blinds", "hostId", "youId", "blindsUpAfterHand" },
  "players": [ { "id","nickname","slot","host","ready","connected","sittingOut","leaving","account","timeBankMs" } ],
  "game":    null | /* PublicState i motorit, njësoj si te TypeScript: vetëm letrat e tua, asnjë dek */,
  "turn":    null | { "playerId","remainingMs","baseRemainingMs","timeBankMs" },   // numëro mbrapsht me orën tënde
  "actions": null | /* ValidActions, vetëm kur ke radhën */,
  "canShow": false, "nextHandInMs": null, "winnerId": null }
{ "type": "error",  "code": "...", "message": "...", "version": 17 }
{ "type": "closed", "reason": "left" | "replaced" | "expired" | "empty" | "error" }
```

## Rregullat e lojës

- **Letrat:** deku përzihet vetëm në server (Fisher–Yates me `SecureRandom`). `game.players[i].holeCards` është `null`
  për të gjithë përveç teje, deri sa dora arrin `SHOWDOWN`. Pas fitores me fold, letrat e fituesit dërgohen vetëm nëse zgjedh `show`.
- **Radha:** 30 s (cilësim) + time bank (zbritet vetëm koha mbi afatin bazë). Kur mbaron: `check` nëse lejohet, ndryshe `fold`.
  Dy radhë të humbura → "Sitting Out" (vepron pas ~1.5 s); `sitIn` e kthen.
- **Shkëputja:** "Sitting Out"; në radhën e tij vepron vetë `check`/`fold` pas 8 s. Rilidhja me të njëjtin sekret brenda 5 minutave
  e kthen në ulësjen e vet me gjendjen e plotë. Pas 5 minutash largohet (fold, çipat hiqen). Në dhomën e pritjes, 60 s.
- **Faza e dorës:** serveri vetë kalon flop/turn/river (1.2 s pauzë) dhe fillon dorën tjetër pas 6 s.
- **Fundi:** kur mbetet më pak se dy lojtarë me çipa → `FINISHED` + `winnerId`; host-i mund të bëjë `rematch`.
- **Statistikat:** për çdo dorë, çdo lojtar i **loguar** regjistron `potWon` (çipat e fituara nga pot-et) me
  `clientId = online:<kodi>:<dora>:<userId>`. Mysafirët nuk regjistrohen.
- **Skadimi:** tavolina mbyllet pas 30 min pa asnjë komandë reale (ping/sync nuk llogariten). Maksimumi 100 tavolina,
  3 të hapura për përdorues, 5 krijime / 10 min për përdorues, 20 për adresë, 60 kërkime / minutë për adresë.
  Komandat për ulëse: rafal 10, pastaj 5/s.

## Ekzekutimi lokal

Backend-i kërkon Postgres si zakonisht (shih `application.properties`; përdoruesi/DB lokal `card_games`):

```powershell
cd backend
mvn spring-boot:run
```

Testet e serverit (nuk kërkojnë bazë të dhënash):

```powershell
cd backend
mvn test
```

## Klienti (Angular) — `card-games-frontend/src/app/games/poker`

| Pjesa | Skedari |
|---|---|
| Hyrja: "Play vs Bots" / "Play with Friends", linku i ftesës `/poker?room=KODI` | `components/poker-home` |
| "Create Table", "Join Table", dhoma e pritjes, treguesi i lidhjes | `online/poker-create`, `poker-join`, `poker-lobby`, `poker-connection` (`.component.ts`) |
| Tavolina online (ripërdor `poker-table`, `poker-actions`, `poker-rankings`) | `online/poker-online.component.*` |
| REST + STOMP, rilidhja, `pending` pa përditësim optimist | `online/poker-online.service.ts` |
| Ulëset e mia (sekreti) në këtë pajisje | `online/online-storage.ts` |

- **Asnjë rregull loje te klienti online.** Ai tregon `snapshot.game` siç vjen dhe dërgon vetëm `{type, amount?}` + `version`.
  Pas një veprimi butonat çaktivizohen deri sa serveri konfirmon (version i ri, `error` ose 4 s pa përgjigje → `sync`).
- **Lidhja:** `sync` çdo 10 s (mban ulësen gjallë dhe provon serverin); 30 s pa asnjë mesazh → lidhja hidhet dhe hapet sërish;
  `offline`/`visibilitychange` e kontrollojnë menjëherë. Treguesi: Connected → Reconnecting… → (pas 15 s) Disconnected.
- **Rifreskimi / rilidhja:** sekreti ruhet në `localStorage` sipas kodit të tavolinës; `/poker?room=KODI` kthen lojtarin te ulësja e vet.
  Një STOMP `ERROR` (tavolina s'ekziston më, p.sh. pas një deploy) e harron ulësen dhe shpjegon pse.
- **Dy skeda me të njëjtën ulëse:** e dyta e merr ulësen, e para merr `closed: replaced` dhe nuk rilidhet vetë ("Use here" e merr mbrapsht).
- Endpoint-i vjen nga `environment.pokerWsEndpoint` (`ws://localhost:8080/ws-poker` / `wss://pesekatesh-backend.onrender.com/ws-poker`).

### Provë lokale me dy klientë

```powershell
cd backend; mvn spring-boot:run          # serveri (Postgres lokal)
cd card-games-frontend; npm start        # klienti te http://localhost:4200
```

Dy skedat e të njëjtit shfletues ndajnë `localStorage` (do ta ndanin edhe ulësen). Hap njërin te `http://localhost:4200` (host,
me llogari) dhe tjetrin te `http://127.0.0.1:4200` (mysafir, me linkun e ftesës), ose përdor dy shfletues / një telefon.

## Kufizime të njohura

- Gjendja është në kujtesë: rinisja e serverit (p.sh. Manual Deploy në Render) i mbyll të gjitha tavolinat. Një instancë e vetme.
- Një lojtar që fshin sekretin e ulëses (mysafir pa llogari) s'mund ta rimarrë ulësjen; përdoruesit e loguar po.
- Blinds-i shkon edhe për lojtarët "Sitting Out" (motori u ndan letra gjithë atyre me çipa).
- Rezultatet online në statistika besohen si çdo rezultat tjetër: dy llogari të të njëjtit person mund t'i rrisin statistikat.
- Nuk ka pre-action (p.sh. "Check/Fold" para radhës) dhe nuk ka histori të duarve të mëparshme (opsionale në specifikim); loja e fundit shihet te `game.log` dhe `game.result`.
