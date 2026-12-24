// What the site shows. Everything here is public data from the Lichess broadcast.
import { readShareParams } from './lib/share';

const params = new URLSearchParams(window.location.search);

/** Deep link: `?parti=3` opens game 3 of the match, `&hamle=24` shows the position after 24 half-moves. */
const linked = readShareParams(window.location.search);

/** This site's own address. The personal site frames it from here, because some networks cannot reach vercel.app. */
export const OWN_HOST = 'satranc.ozgurakanay.com';

/** The World Rapid & Blitz Championships, Istanbul, 26 to 30 December 2026. One of its tournaments names the whole event. */
export const EVENT_TOUR_ID = 'wUgQa6Qd';
/** The day it begins. Streams from before then belong to something else. */
export const EVENT_STARTS_AT = Date.UTC(2026, 11, 26);
/** The World Championship match of November and December 2026, which this site was made for. */
export const MATCH_TOUR_ID = 'qfkdt8mn';
/** Lichess broadcast tournament id. `?tour=` picks another broadcast. A shared link to a game of the match still opens the match. */
export const TOUR_ID = params.get('tour') || (linked.gameNo ? MATCH_TOUR_ID : EVENT_TOUR_ID);
/** The page is a match of two players, game after game. Anything else is an event on many boards. */
export const IS_MATCH = TOUR_ID === MATCH_TOUR_ID;
/** Optional `?round=` forces a specific round id. */
export const FORCED_ROUND_ID = params.get('round');

export const LINKED_GAME_NO = linked.gameNo;
export const LINKED_PLY = linked.ply;

/** `?oyun=aq4Oqyux.m94y0dnm` opens one board of an event: its round and its game on Lichess. */
export const LINKED_BOARD = linked.board;

export const LICHESS = 'https://lichess.org';
export const GAMES_IN_MATCH = 14;
export const POINTS_TO_WIN = 7.5;

export interface KnownPlayer {
  name: string;
  short: string;
  fed: string;
}

/** Display names keyed by FIDE id (the feed uses "Surname, Name" forms). */
export const KNOWN_PLAYERS: Record<string, KnownPlayer> = {
  '46616543': { name: 'Gukesh Dommaraju', short: 'Gukesh', fed: 'IND' },
  '14205483': { name: 'Javokhir Sindarov', short: 'Sindarov', fed: 'UZB' },
  // The Turkish players of the 2026 World Rapid & Blitz, with the letters the lists leave out.
  '44507356': { name: 'Ediz Gürel', short: 'Gürel', fed: 'TUR' },
  '44599790': { name: 'Yağız Kaan Erdoğmuş', short: 'Erdoğmuş', fed: 'TUR' },
  '6300545': { name: 'Vahap Şanal', short: 'Şanal', fed: 'TUR' },
  '6302181': { name: 'Emre Can', short: 'Can', fed: 'TUR' },
  '6336760': { name: 'Cem Kaan Gökerkan', short: 'Gökerkan', fed: 'TUR' },
  '44517173': { name: 'Eray Kılıç', short: 'Kılıç', fed: 'TUR' },
  '34544712': { name: 'Adar Tarhan', short: 'Tarhan', fed: 'TUR' },
  '51607948': { name: 'Atilla Kuru', short: 'Kuru', fed: 'TUR' },
  '26363542': { name: 'Baver Yılmaz', short: 'Yılmaz', fed: 'TUR' },
  '44513089': { name: 'Taylan Rüzgar İnce', short: 'İnce', fed: 'TUR' },
  '26311259': { name: 'Arda Cankurt', short: 'Cankurt', fed: 'TUR' },
  '4130189': { name: 'Ekaterina Atalık', short: 'Atalık', fed: 'TUR' },
  '34557431': { name: 'Gülenay Aydın', short: 'Aydın', fed: 'TUR' },
  '6364063': { name: 'Sıla Çağlar', short: 'Çağlar', fed: 'TUR' },
  '51608383': { name: 'Beren Kalyoncu', short: 'Kalyoncu', fed: 'TUR' },
  '34560556': { name: 'Elifnaz Akat', short: 'Akat', fed: 'TUR' },
  '6303692': { name: 'Algı Acarbay', short: 'Acarbay', fed: 'TUR' },
  '34588124': { name: 'Elif Zeren Yıldız', short: 'Yıldız', fed: 'TUR' },
  '44505175': { name: 'Ecrin Efsa Büyük', short: 'Büyük', fed: 'TUR' },
};

export interface StreamPreset {
  id: string;
  label: string;
  lang: 'tr' | 'en';
  /** YouTube channel id; its current live stream is embedded when no video is pinned. */
  channelId: string;
  /** Page to open in a new tab. */
  url: string;
  /** Exact video per game number, when known. Otherwise the stream is found automatically. */
  videos?: Record<number, string>;
  /** Stream titles to skip when choosing automatically. */
  exclude?: RegExp;
}

/**
 * Checked on 26 Nov 2026, during game 3. Chess.com Türkçe streams on YouTube,
 * Twitch and Kick; YouTube is its main home (largest audience by far, the
 * match stream is scheduled there, and the embed needs no per-domain setup),
 * so only YouTube is listed.
 *
 * It is the only Turkish channel here. SatranChess was removed at Özgür's
 * request. A look at the live-stream feeds of some 150 Turkish chess channels
 * and at what was live on YouTube during the game found no other Turkish
 * channel streaming the match, so none was added.
 */
export const STREAM_PRESETS: StreamPreset[] = [
  {
    id: 'yt-chesscomtr',
    label: 'Chess.com Türkçe',
    lang: 'tr',
    channelId: 'UCTQbZcv-4ImPg9rC9jIjzpQ',
    url: 'https://www.youtube.com/@chesscomturkce/live',
    videos: { 1: 'Q102LHSWMOg' },
  },
  {
    id: 'yt-chesscom',
    label: 'Chess.com (EN)',
    lang: 'en',
    channelId: 'UC5kS0l76kC0xOzMPtOmSFGw',
    url: 'https://www.youtube.com/@chess/live',
    videos: { 1: '2JKUu5nRN8A' },
  },
  {
    id: 'yt-fide',
    label: 'FIDE (EN)',
    lang: 'en',
    channelId: 'UC9B47GnzCRFHTT1BIBWvStQ',
    url: 'https://www.youtube.com/@FIDE_chess/live',
    videos: { 1: '7dyXiy2kWsw' },
    // FIDE also runs a stream of the board without commentary
    exclude: /no commentary/i,
  },
];

/** Listed first in the score line. */
export const CHAMPION_FIDE_ID = '46616543';

export const REPO_URL = 'https://github.com/ozgurbuluta/satrancWC26';
