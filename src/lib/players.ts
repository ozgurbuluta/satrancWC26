// Everyone who can be looked up and starred: the official starting lists of the event, and whoever else turns up in a
// published round.
import roster from '../data/roster.json';
import { KNOWN_PLAYERS } from '../config';

export interface Player {
  /** FIDE id. The one key a player has in every list, every round and on this browser. */
  id: string;
  /** As the lists and the feed write it: "Surname, First names". */
  name: string;
  title?: string;
  fed?: string;
  rapid?: number;
  blitz?: number;
  /** On the women's starting lists. */
  women: boolean;
}

type Row = [id: string, name: string, title: string, fed: string, rapid: number, blitz: number, lists: number];
/** Bits of the starting lists in `roster.json`: open rapid, open blitz, women's rapid, women's blitz. */
const WOMEN = 4 | 8;

/** The rating a list shows: rapid, or blitz for someone who only plays that. */
export const ratingOf = (p: Player): number => p.rapid ?? p.blitz ?? 0;

/** The starting lists, strongest first. */
export const ROSTER: Player[] = (roster as Row[])
  .map(([id, name, title, fed, rapid, blitz, lists]) => ({
    id,
    name,
    title: title || undefined,
    fed,
    rapid: rapid || undefined,
    blitz: blitz || undefined,
    women: (lists & WOMEN) !== 0,
  }))
  .sort((a, b) => ratingOf(b) - ratingOf(a));

const byId = new Map(ROSTER.map(p => [p.id, p]));
export const rosterPlayer = (id: string | undefined): Player | undefined => (id ? byId.get(id) : undefined);

/** Letters that do not come apart into a plain letter and an accent. */
const PLAIN: Record<string, string> = { ı: 'i', ø: 'o', ł: 'l', đ: 'd', ß: 'ss', æ: 'ae', œ: 'oe', ð: 'd', þ: 'th' };

/** A name the way someone types it in a hurry: no accents, no capitals, no Turkish dots, single spaces. */
export const fold = (text: string): string =>
  text
    .replace(/İ/g, 'i')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[ıøłđßæœðþ]/g, c => PLAIN[c])
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** Everything a player can be found by: the name in both orders as the feed writes it, and as this site writes it. */
const haystack = (p: Player): string => ` ${fold(p.name)} ${fold(KNOWN_PLAYERS[p.id]?.name ?? '')} ${(p.fed ?? '').toLowerCase()} `;
const haystacks = new WeakMap<Player, string>();
const searchable = (p: Player): string => {
  let text = haystacks.get(p);
  if (text === undefined) haystacks.set(p, (text = haystack(p)));
  return text;
};

/** Players in which every word of the query starts a word of the name (or the country code). Order is kept. */
export const searchPlayers = (query: string, players: Player[] = ROSTER): Player[] => {
  const words = fold(query).split(' ').filter(Boolean);
  if (!words.length) return players;
  return players.filter(p => words.every(w => searchable(p).includes(` ${w}`)));
};
