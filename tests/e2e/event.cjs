// The event page in a real browser, on a small event that is played here: the
// broadcast goes on through every view and game, favourites are found, starred
// and still there after a reload, a note comes when a favourite's game turns
// and never two within thirty seconds, and nothing runs over at any width.
//
// Not part of CI (it needs a browser). To run it:
//   npm run build && npx vite preview --port 4173 --host 127.0.0.1
//   node tests/e2e/event.cjs [folder for screenshots]
const { chromium } = require('playwright');

const APP = 'http://127.0.0.1:4173';
const TOUR = 'wUgQa6Qd';
const WOMEN = 'ZgU5O7qM';
const out = process.argv[2] || '.';
const results = [];
const check = (name, ok, detail = '') => {
  results.push(ok);
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? '  (' + detail + ')' : ''}`);
};

const P = (name, fideId, fed, rating) => ({ name, fideId, fed, rating, title: 'GM' });
const CARLSEN = P('Carlsen, Magnus', 1503014, 'NOR', 2824);
const NEPO = P('Nepomniachtchi, Ian', 4168119, 'FID', 2740);
const YAGIZ = P('Erdogmus, Yagiz Kaan', 44599790, 'TUR', 2536);
const EDIZ = P('Gurel, Ediz', 44507356, 'TUR', 2539);
const ATALIK = P('Atalik, Ekaterina', 4130189, 'TUR', 2354);
const other = n => P(`Player${n}, Some`, 9000000 + n, 'GER', 2600 - n);

/** Openings that differ, so every board has a position of its own. */
const LINES = [
  ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4', 'Nf6', 'O-O', 'Be7'],
  ['d4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6', 'Bg5', 'Be7', 'e3', 'O-O'],
  ['c4', 'e5', 'Nc3', 'Nf6', 'g3', 'd5', 'cxd5', 'Nxd5', 'Bg2', 'Nb6'],
  ['Nf3', 'd5', 'g3', 'Nf6', 'Bg2', 'e6', 'O-O', 'Be7', 'd3', 'O-O'],
  ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6'],
  ['e4', 'c6', 'd4', 'd5', 'Nc3', 'dxe4', 'Nxe4', 'Bf5', 'Ng3', 'Bg6'],
];
const board = (id, no, white, black, turns) => ({ id, no, white, black, line: turns ?? LINES[no % LINES.length], plies: turns ? 6 : 8, result: '*' });
/** Level after six half-moves; two later White has given away the queen. The page's own engine has to see that. */
const TURNS = [
  ['e4', 'e5', 'Qh5', 'Nc6', 'a3', 'Nf6', 'Qxe5+', 'Nxe5'],
  ['d4', 'Nf6', 'Qd3', 'd5', 'Qg3', 'Nc6', 'Qxc7', 'Qxc7'],
];

const newWorld = () => ({
  rounds: {
    [TOUR]: { id: 'openRnd1', name: 'FIDE World Rapid & Blitz Championships 2026 | Rapid | Open', boards: [board('gCarlsen', 1, CARLSEN, other(1)), board('gNepomni', 2, NEPO, other(2), TURNS[1]), board('gErdogmu', 3, other(3), YAGIZ, TURNS[0]), board('gGurelEd', 4, EDIZ, other(4))] },
    [WOMEN]: { id: 'womnRnd1', name: 'FIDE World Rapid & Blitz Championships 2026 | Rapid | Women', boards: [board('gAtalikE', 5, ATALIK, other(5))] },
  },
});

(async () => {
  const { Chess } = await import('chessops/chess');
  const { makeFen, INITIAL_FEN } = await import('chessops/fen');
  const { parseSan } = await import('chessops/san');
  const { makeUci } = await import('chessops/util');
  const position = b => {
    const pos = Chess.default();
    let lastMove;
    for (const san of b.line.slice(0, b.plies)) {
      const move = parseSan(pos, san);
      lastMove = makeUci(move);
      pos.play(move);
    }
    return { fen: b.plies ? makeFen(pos.toSetup()) : INITIAL_FEN, lastMove };
  };
  const pgn = (roundId, b) => {
    const moves = b.line.slice(0, b.plies).map((san, i) => `${i % 2 ? `${(i + 1) / 2}...` : `${i / 2 + 1}.`} ${san} { [%clk 0:14:${String(59 - i).padStart(2, '0')}] }`).join(' ');
    return `[Event "Test"]\n[Round "1.${b.no}"]\n[White "${b.white.name}"]\n[Black "${b.black.name}"]\n[Result "${b.result}"]\n[WhiteFideId "${b.white.fideId}"]\n[BlackFideId "${b.black.fideId}"]\n[TimeControl "15 mins + 10 secs increment"]\n[GameURL "https://lichess.org/broadcast/t/r/${roundId}/${b.id}"]\n\n${moves} ${b.result}\n\n\n`;
  };

  const browser = await chromium.launch();
  const open = async (opts = {}) => {
    const world = newWorld();
    if (opts.before) for (const x of Object.values(world.rounds)) x.boards = [];
    const ctx = await browser.newContext({ viewport: opts.viewport ?? { width: 1440, height: 900 }, isMobile: !!opts.phone, hasTouch: !!opts.phone, deviceScaleFactor: 1 });
    if (opts.stars) await ctx.addInitScript(list => { try { if (!localStorage.getItem('satranc:favourites')) localStorage.setItem('satranc:favourites', JSON.stringify(list)); } catch { /* the frame of the video */ } }, opts.stars.map(p => ({ id: String(p.fideId), name: p.name, women: false })));
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(String(e).slice(0, 200)));
    page.on('console', m => { if (/Content Security Policy|Refused to/i.test(m.text())) errors.push('CSP: ' + m.text().slice(0, 200)); });
    const video = { loads: 0 };
    await ctx.route(/^https:\/\/www\.youtube\.com\//, r => {
      video.loads++;
      return r.fulfill({ contentType: 'text/html', body: '<body style="background:#111;color:#889"><p id="n">0</p><script>let n=0;setInterval(()=>{document.getElementById("n").textContent=++n},100)</script>' });
    });
    /** How long the video has been playing, in tenths of a second. It starts again from nothing if the frame is ever rebuilt. */
    video.time = async () => Number(await page.frameLocator('.player-frame iframe').locator('#n').innerText());
    await ctx.route('**/api/streams**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{"channels":{}}' }));
    await ctx.route('https://explorer.lichess.ovh/**', r => r.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' }, body: '{}' }));
    const began = Date.now() + (opts.before ? 3 * 24 * 60 : -5) * 60_000;
    await ctx.route('https://lichess.org/**', r => {
      const u = new URL(r.request().url());
      const headers = { 'access-control-allow-origin': '*' };
      const json = body => r.fulfill({ status: 200, contentType: 'application/json', headers, body: JSON.stringify(body) });
      const all = Object.values(world.rounds);
      const study = /^\/api\/study\/(\w+)\/(\w+)\.pgn$/.exec(u.pathname);
      const text = body => r.fulfill({ status: 200, contentType: 'application/x-chess-pgn', headers, body });
      if (study) return text(pgn(study[1], all.flatMap(x => x.boards).find(b => b.id === study[2])));
      const round = all.find(x => u.pathname.includes(x.id));
      if (round && u.pathname.endsWith('.pgn')) return text(round.boards.map(b => pgn(round.id, b)).join(''));
      if (round)
        return json({
          round: { id: round.id, name: 'Round 1', ongoing: !opts.before },
          games: round.boards.map(b => ({ id: b.id, ...position(b), status: b.result === '1/2-1/2' ? '½-½' : b.result, thinkTime: 5, players: [b.white, b.black].map(p => ({ ...p, clock: 80000 })) })),
        });
      const tour = world.rounds[u.pathname.split('/').pop()];
      if (!tour) return r.fulfill({ status: 404, headers, body: '{}' });
      return json({
        tour: { id: TOUR, name: tour.name, slug: 't', url: '', info: {} },
        group: { id: 'g', name: 'FIDE World Rapid & Blitz Championships 2026', tours: Object.entries(world.rounds).map(([id, x]) => ({ id, name: x.name })) },
        rounds: [
          { id: tour.id, name: 'Round 1', slug: 'round-1', url: '', startsAt: began, ongoing: !opts.before },
          { id: tour.id.replace('1', '2'), name: 'Round 2', slug: 'round-2', url: '', startsAt: began + 3600e3 },
        ],
      });
    });
    await page.goto(`${APP}/${opts.query ?? ''}`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector(opts.before ? '.before-event' : '.board-col cg-board piece', { timeout: 25000 });
    await page.waitForTimeout(1200);
    return { ctx, page, world, errors, video };
  };
  const names = page => page.evaluate(() => [...document.querySelectorAll('.board-col .player-bar')].map(x => x.innerText.replace(/\s+/g, ' ')).join(' / '));
  const nav = (page, n, phone) => page.locator(phone ? '.bottomnav button' : '.viewnav button').nth(n).click();

  const desktop = async () => {
    const { ctx, page, errors, video } = await open();
    check('without favourites the front page opens the first board of the event', /Carlsen/.test(await names(page)), await names(page));
    const before = await video.time();
    for (const [n, title] of [[1, 'Hızlı Açık'], [2, 'Türk oyuncular'], [3, 'Favorilerin']]) {
      await nav(page, n);
      check(`the view with "${title}" opens beside the video`, (await page.locator('.list-view h2', { hasText: title }).count()) === 1);
    }
    check('sixteen stars at most is said beside the list', /0 \/ 16/.test(await page.locator('.list-view').innerText()));
    await page.fill('#favourites-search', 'yagiz kaan erdogmus');
    const found = page.locator('.finder .player-line, .finder li');
    check('a player is found without Turkish letters', (await found.count()) === 1 && /Yağız Kaan Erdoğmuş/.test(await found.first().innerText()), await found.first().innerText());
    await page.locator('.finder .star').first().click();
    for (const q of ['Carlsen', 'nepo']) {
      await page.fill('#favourites-search', q);
      await page.locator('.finder .star').first().click();
    }
    const chips = page.locator('.quickbar .quick');
    check('the three favourites stand in the row at the top', (await chips.count()) === 3, (await page.locator('.quickbar').innerText()).replace(/\s+/g, ' '));
    for (const who of ['Carlsen', 'Nepomniachtchi', 'Erdoğmuş']) {
      await chips.filter({ hasText: who }).click();
      await page.waitForFunction(w => [...document.querySelectorAll('.board-col .player-bar')].some(x => x.textContent.includes(w)), who, { timeout: 5000 });
    }
    check('one press goes to each of their games', /Erdoğmuş/.test(await names(page)), await names(page));
    await page.keyboard.press('ArrowLeft');
    check('the arrow keys still step through the moves', (await page.locator('.go-live, .move-strip .btn').count()) > 0);
    const after = await video.time();
    check('the video was loaded once and never stopped', video.loads === 1 && after > before, `${video.loads} load, ${before} -> ${after}`);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.quickbar .quick');
    await page.waitForTimeout(1200);
    check('the favourites are still there after a reload', (await chips.count()) === 3);
    check('no page errors or CSP violations', errors.length === 0, errors.join(' | '));
    await ctx.close();
  };

  const notes = async () => {
    const { ctx, page, world, errors, video } = await open({ stars: [CARLSEN, YAGIZ, NEPO] });
    await page.locator('.quickbar .quick', { hasText: 'Carlsen' }).click();
    await page.waitForTimeout(5000);
    const toast = page.locator('.toast');
    check('nothing is said while the games are level', (await toast.count()) === 0);
    const [, nepo, yagiz] = world.rounds[TOUR].boards;
    yagiz.plies = 8;
    await toast.waitFor({ timeout: 40000 });
    const first = Date.now();
    const said = (await toast.innerText()).replace(/\s+/g, ' ');
    check('a note comes when Yağız Kaan is winning elsewhere', /Erdoğmuş/.test(said) && /[+−]\d|#/.test(said), said);
    const box = await toast.boundingBox();
    const clear = async sel => {
      const b = await page.locator(sel).boundingBox();
      return box.x >= b.x + b.width || box.x + box.width <= b.x || box.y >= b.y + b.height || box.y + box.height <= b.y;
    };
    check('it covers neither the board nor the video', (await clear('.board-col cg-board')) && (await clear('.player-frame')), JSON.stringify(box));
    await page.screenshot({ path: `${out}/event-note.png` });
    nepo.plies = 8;
    await page.waitForFunction(() => /Nepomniachtchi/.test(document.querySelector('.toast')?.textContent ?? ''), null, { timeout: 60000 });
    // measured from when this script saw the first one, a moment after the page showed it
    const gap = (Date.now() - first) / 1000;
    check('the next one waits until thirty seconds have passed', gap >= 29, `${gap.toFixed(1)} s`);
    await toast.locator('.btn, button').first().click();
    await page.waitForTimeout(800);
    check('it leads to that game, with the video still playing', /Nepomniachtchi/.test(await names(page)) && video.loads === 1, await names(page));
    check('no page errors in the notes', errors.length === 0, errors.join(' | '));
    await ctx.close();
  };

  const before = async () => {
    const { ctx, page, errors, video } = await open({ before: true });
    const said = await page.locator('.stream').innerText();
    check('days before the event the player says when the stream opens', /Turlar başlayınca/.test(said) && video.loads === 0, said.replace(/\s+/g, ' '));
    await page.locator('.before-event .btn', { hasText: 'Favorilerini seç' }).click();
    await page.waitForSelector('.finder .star');
    const offered = await page.locator('.finder .star').count();
    check('and favourites can already be chosen', offered >= 20, `${offered} players in sight`);
    await page.locator('.stream-wait .btn').click();
    await page.waitForSelector('.player-frame iframe');
    await nav(page, 1);
    await page.waitForTimeout(400);
    check('the stream can be opened all the same, and stays', video.loads === 1 && (await page.locator('.player-frame iframe').count()) === 1);
    check('no page errors before the event', errors.length === 0, errors.join(' | '));
    await ctx.close();
  };

  const widths = async () => {
    for (const [width, height] of [[320, 640], [390, 844], [768, 1024], [1024, 768], [1280, 720], [1920, 1080]]) {
      const phone = width < 700;
      const { ctx, page, errors } = await open({ viewport: { width, height }, phone, stars: [CARLSEN, YAGIZ, NEPO, EDIZ, other(3)] });
      const over = [];
      const small = [];
      for (const n of [0, 1, 2, 3]) {
        const bottom = await page.locator('.bottomnav').isVisible();
        await nav(page, n, bottom);
        await page.waitForTimeout(250);
        over.push(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth));
        if (phone)
          small.push(...(await page.evaluate(() => [...document.querySelectorAll('.quickbar button, .bottomnav button, .list-view button, .list-view input')].filter(x => x.offsetParent).map(x => ({ c: x.className || x.id || x.textContent, h: Math.round(x.getBoundingClientRect().height), w: Math.round(x.getBoundingClientRect().width) })).filter(x => x.h < 40 || x.w < 28))));
        if (width === 390 || width === 768) await page.screenshot({ path: `${out}/event-${width}-${n}.png` });
      }
      check(`nothing runs over at ${width} px in any view`, over.every(x => x <= 0), over.join(', '));
      if (phone) check(`everything to press is large enough at ${width} px`, small.length === 0, JSON.stringify(small.slice(0, 6)));
      check(`no page errors at ${width} px`, errors.length === 0, errors.join(' | '));
      await ctx.close();
    }
  };

  const rotate = async () => {
    const portrait = { width: 390, height: 844 };
    const { ctx, page, video, errors } = await open({ viewport: portrait, phone: true, stars: [EDIZ] });
    await page.waitForSelector('.captured piece.pawn');
    check('the board and favourite show the same round and table', await page.evaluate(() =>
      ['.board-pairing', '.quick.active'].every(selector =>
        document.querySelector(selector + ' .pairing-label')?.textContent === '1. tur · 4. masa')));
    check('captures use the same pawns as the board', await page.evaluate(() => ['black', 'white'].every(color => {
      const art = selector => getComputedStyle(document.querySelector(selector)).backgroundImage;
      const captured = art('.captured piece.pawn.' + color);
      return captured !== 'none' && captured === art('.board-wrap cg-board piece.pawn.' + color);
    })));
    await page.evaluate(() => window.scrollTo(0, 200));
    for (const [width, height] of [[844, 390], [667, 320], [932, 430]]) {
      await page.setViewportSize({ width, height });
      await page.waitForFunction(() => {
        const board = document.querySelector('.board-wrap cg-board').getBoundingClientRect();
        const frame = document.querySelector('.board-wrap').getBoundingClientRect();
        const strip = document.querySelector('.strip-track').getBoundingClientRect();
        const move = document.querySelector('.strip-track .move.active').getBoundingClientRect();
        return !scrollY && Math.abs(board.width - frame.width) < 8 &&
          move.left >= strip.left - 1 && move.right <= strip.right + 1;
      }, null, { timeout: 3000 });
      check(`board, clocks, video and move controls fit sideways at ${width} × ${height}`, await page.evaluate(() => {
        const bounds = selector => document.querySelector(selector).getBoundingClientRect();
        const board = bounds('.board-wrap cg-board');
        const video = bounds('.player-frame iframe');
        const fits = rect => rect.width > 0 && rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom <= innerHeight;
        return fits(board) && board.width === board.height && video.left > board.right &&
          Math.abs(video.width * 9 / 16 - video.height) < 1 && fits(video) &&
          ['.eval-strip', '.board-pairing', '.player-white .clock', '.player-black .clock', '.move-strip', '.bottomnav'].every(s => fits(bounds(s))) &&
          document.documentElement.scrollWidth <= innerWidth;
      }));
    }
    await page.setViewportSize(portrait);
    await page.waitForFunction(() => document.querySelector('.board-wrap').getBoundingClientRect().top > 100);
    await page.locator('.board-pairing').click();
    await page.locator('#games-search').fill('4');
    await page.waitForSelector('.board-line.open');
    check('a tap takes you to the pairings and the board number finds the game',
      await page.locator('.board-line').count() === 1 && await page.locator('.line-no').textContent() === '1. tur · 4. masa');
    check('turning the phone back keeps the same broadcast playing', video.loads === 1 && errors.length === 0, errors.join(' | '));
    await ctx.close();
  };

  // They do not touch each other: each has a browser context and an event of its own.
  await Promise.all([before(), desktop(), notes(), widths(), rotate()]);
  await browser.close();
  console.log(`\n${results.filter(Boolean).length}/${results.length} checks passed`);
  process.exit(results.every(Boolean) ? 0 : 1);
})().catch(e => {
  console.error(e);
  process.exit(1);
});
