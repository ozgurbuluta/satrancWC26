// Chooses the right YouTube video of a channel: for a game of the match, or for a day of an event.

export interface StreamEntry {
  id: string;
  title: string;
  /** ISO date the stream was created on YouTube. */
  published: string;
}

/** Recent live streams per YouTube channel id, newest first. */
export type StreamFeeds = Record<string, StreamEntry[]>;

export const fetchStreamFeeds = async (channelIds: string[]): Promise<StreamFeeds> => {
  const res = await fetch(`${import.meta.env.BASE_URL}api/streams?channels=${channelIds.join(',')}`);
  // A static host without the function answers with the page itself; treat that as "no data".
  if (!res.ok || !(res.headers.get('content-type') ?? '').includes('json')) throw new Error('no stream feed');
  return ((await res.json()) as { channels: StreamFeeds }).channels;
};

// The players or the title sponsor must be named: "World Championship" alone also matches other events.
const ABOUT_MATCH = /gukesh|sindarov|salesforce/i;
const NOT_A_GAME = /ceremony|press conference|warm-?up|preview|council|closing|tören|basın toplantısı/i;

/** "Game 3", "Round 3", "3. Oyun", "3. Parti", "3. Gün" → 3 */
export const gameNumber = (title: string): number | undefined => {
  const m = /\b(?:game|round)\s*#?\s*(\d{1,2})\b/i.exec(title) ?? /(?:^|[^\d])(\d{1,2})\s*\.\s*(?:oyun|parti|gün|maç|tur)/i.exec(title);
  return m ? Number(m[1]) : undefined;
};

const DAY = 24 * 3600 * 1000;

const newest = (list: StreamEntry[]): StreamEntry | undefined =>
  [...list].sort((a, b) => Date.parse(b.published) - Date.parse(a.published))[0];

/**
 * Video for game `roundNo`, or undefined to fall back to "whatever the channel
 * is streaming live right now".
 *
 * A title that names the game number is trusted for any game. Titles without a
 * number are only used for games that are over (to find that day's recording):
 * for the game being played, the channel's own live stream is the safer choice.
 */
export const pickVideo = (
  entries: StreamEntry[] | undefined,
  roundNo: number,
  round: { startsAt?: number; finished?: boolean } | undefined,
  exclude?: RegExp,
): string | undefined => {
  if (!entries?.length || roundNo < 1) return undefined;
  // A stream belongs to a game only if it was created around that game: a
  // channel's older videos can name the same players and carry a number too.
  const near = (e: StreamEntry) => {
    if (round?.startsAt === undefined) return true;
    const t = Date.parse(e.published);
    return Number.isNaN(t) || (t >= round.startsAt - 10 * DAY && t <= round.startsAt + 2 * DAY);
  };
  const candidates = entries.filter(e => ABOUT_MATCH.test(e.title) && !NOT_A_GAME.test(e.title) && !exclude?.test(e.title) && near(e));
  const numbered = candidates.filter(e => gameNumber(e.title) === roundNo);
  if (numbered.length) return newest(numbered)!.id;
  if (!round?.finished || round.startsAt === undefined) return undefined;
  const cutoff = round.startsAt + 8 * 3600 * 1000;
  return newest(candidates.filter(e => gameNumber(e.title) === undefined && Date.parse(e.published) <= cutoff))?.id;
};

// ---------- an event of many boards ----------

// Turkish capitals and dots vary from title to title ("HIZLI", "Hızlı", "Yildirim").
const ABOUT_EVENT = /rapid|blitz|h[ıIiİ]zl[ıIiİ]|y[ıIiİ]ld[ıIiİ]r[ıIiİ]m/i;
const OTHER_EVENT = /speed chess|titled tuesday|salı turnuvası|bullet|freestyle|puzzle/i;

/** The newest recording of an event that began at `since`, or undefined when the channel has none. */
export const pickRecording = (entries: StreamEntry[] | undefined, since: number | undefined, exclude?: RegExp): string | undefined => {
  if (!entries?.length || since === undefined) return undefined;
  const fits = (e: StreamEntry) =>
    Date.parse(e.published) >= since && ABOUT_EVENT.test(e.title) && !OTHER_EVENT.test(e.title) && !NOT_A_GAME.test(e.title) && !exclude?.test(e.title);
  return newest(entries.filter(fits))?.id;
};

const HOUR = 3600 * 1000;

/** Whether the channels are on the air: a round is being played, or the next one is close. Breaks between rounds count. */
export const isPlayingTime = (rounds: { startsAt?: number; ongoing?: boolean; finished?: boolean }[], now: number): boolean =>
  rounds.some(r => r.ongoing || (!r.finished && r.startsAt !== undefined && r.startsAt - now <= 2 * HOUR && now - r.startsAt <= 6 * HOUR));

export interface EventVideo {
  channelId: string;
  /** Undefined: whatever the channel is streaming live. */
  video?: string;
  /** The channel's live stream has been on during play: it stays, whatever is recorded later. */
  live: boolean;
}

/**
 * What the player shows next. A video someone may be watching is never swapped for another: during play it is the
 * channel's live stream, and stays that after the last round. Between the days it is the last recording, until
 * the rounds begin again.
 */
export const nextEventVideo = (
  shown: EventVideo | undefined,
  now: { channelId: string; playing: boolean; recording?: string; paused?: boolean },
): EventVideo => {
  const same = shown?.channelId === now.channelId ? shown : undefined;
  if (same?.live) return same;
  // Someone catching up on yesterday's game keeps yesterday's video.
  if (same?.video && (!now.playing || now.paused)) return same;
  if (now.playing) return { channelId: now.channelId, live: true };
  if (same && !now.recording) return same;
  return { channelId: now.channelId, video: now.recording, live: false };
};
