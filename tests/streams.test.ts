import { describe, expect, it } from 'vitest';
import { gameNumber, isPlayingTime, nextEventVideo, pickRecording, pickVideo, type StreamEntry } from '../src/lib/streams';

// Real feed entries as the channels listed them on 25 November 2026.
const FIDE: StreamEntry[] = [
  { id: 'Q303vJR9W3E', published: '2026-11-24T20:57:00+00:00', title: '🇮🇳 Gukesh 🆚 Sindarov 🇺🇿 | Game 2 | Salesforce FIDE World Championship 2026 | No Commentary' },
  { id: 'i_0ELvDXYQc', published: '2026-11-24T20:48:00+00:00', title: '♟ Chess | Salesforce FIDE World Championship 2026 | Game 2 | 🇮🇳 Gukesh D 🆚 Javokhir Sindarov 🇺🇿' },
  { id: '7dyXiy2kWsw', published: '2026-11-24T18:42:00+00:00', title: '♟ Chess | Salesforce FIDE World Championship 2026 | Game 1 | 🇺🇿 Javokhir Sindarov 🆚 Gukesh D 🇮🇳' },
  { id: 'TDx2DGiBGhc', published: '2026-11-24T18:01:00+00:00', title: '🇺🇿 Javokhir Sindarov 🆚 Gukesh D 🇮🇳 | Salesforce FIDE World Championship 2026 | No Commentary' },
  { id: 'xRY3ClV_H2Y', published: '2026-11-22T17:20:00+00:00', title: 'Salesforce FIDE World Championship 2026 | Opening ceremony | 🇮🇳 Gukesh D 🆚 Javokhir Sindarov 🇺🇿' },
  { id: 'kznMoPDeWeE', published: '2026-11-22T15:34:00+00:00', title: 'Press Conference | Salesforce FIDE World Championship 2026' },
  { id: 'xL-j4UXDb08', published: '2026-09-27T12:15:00+00:00', title: '♟ FIDE Chess Olympiad 2026 | Round 11 | Sindarov, Assaubayeva, Praggnanandhaa & More' },
];
const CHESSCOM_TR: StreamEntry[] = [
  { id: '3lQTWxzFhz4', published: '2026-11-24T23:17:00+00:00', title: 'Dünya Şampiyonu Kim Olacak? | Gukesh vs Sindarov | Salesforce FIDE Dünya Satranç Şampiyonası' },
  { id: 'Q102LHSWMOg', published: '2026-11-24T18:14:00+00:00', title: 'Dünya Şampiyonu Kim Olacak? | Gukesh vs Sindarov | Salesforce FIDE Dünya Satranç Şampiyonası' },
  { id: 'pTYPlHEFxVc', published: '2026-11-20T20:55:00+00:00', title: 'ŞAMPİYON KİM OLACAK? Alireza vs Giri | Total Chess World Championship Son Gün' },
  { id: 'l8eqK8cxqQk', published: '2026-11-11T20:00:00+00:00', title: 'YENİ TURNUVA! Carlsen, Nepo, Mamedyarov, Caruana | Total Chess World Championship 1. Gün' },
];
const SILENT = /no commentary/i;
const G1 = Date.UTC(2026, 10, 24, 14);
const DAY = 86_400_000;
const start = (n: number) => G1 + (n - 1) * DAY;

describe('finding the stream for a game', () => {
  it('reads the game number from English and Turkish titles', () => {
    expect(['Game 12: X', '3. Oyun | Y', 'Round 7', '11. Gün canlı', 'Dünya Şampiyonu Kim Olacak?', 'FIDE 2026 final'].map(gameNumber)).toEqual([12, 3, 7, 11, undefined, undefined]);
  });

  it('picks the stream that names the game, and skips the one without commentary', () => {
    expect(pickVideo(FIDE, 2, { startsAt: start(2) }, SILENT)).toBe('i_0ELvDXYQc');
    expect(pickVideo(FIDE, 1, { startsAt: start(1), finished: true }, SILENT)).toBe('7dyXiy2kWsw');
  });

  it('never picks a ceremony or press conference', () => {
    for (const n of [1, 2, 3]) expect(['xRY3ClV_H2Y', 'kznMoPDeWeE']).not.toContain(pickVideo(FIDE, n, { startsAt: start(n), finished: true }));
  });

  it("does not mistake another event's numbered stream for a match game", () => {
    // "Olympiad … Round 11 … Sindarov" is from September; Game 11 is in December.
    expect(pickVideo(FIDE, 11, { startsAt: start(14) }, SILENT)).toBeUndefined();
    // "Total Chess World Championship 1. Gün" is not this match at all.
    expect(pickVideo(CHESSCOM_TR, 1, { startsAt: start(1) })).toBeUndefined();
  });

  it('for a game in progress, leaves a title without a number to the channel\'s own live stream', () => {
    expect(pickVideo(CHESSCOM_TR, 2, { startsAt: start(2) })).toBeUndefined();
  });

  it("for a finished game, finds that day's recording by date when the title has no number", () => {
    expect(pickVideo(CHESSCOM_TR, 1, { startsAt: start(1), finished: true })).toBe('Q102LHSWMOg');
  });

  it('returns nothing rather than guess when there is nothing to go on', () => {
    expect(pickVideo(undefined, 1, { startsAt: start(1) })).toBeUndefined();
    expect(pickVideo([], 1, { startsAt: start(1) })).toBeUndefined();
    expect(pickVideo(FIDE, 0, undefined)).toBeUndefined();
    expect(pickVideo(FIDE, 7, { startsAt: start(9) }, SILENT)).toBeUndefined();
  });
});

describe('the video of an event day', () => {
  const START = Date.UTC(2026, 11, 26);
  const TR: StreamEntry[] = [
    { id: 'blitz1', published: '2026-12-29T17:10:00+00:00', title: 'CARLSEN SAHNEDE | FIDE Dünya YILDIRIM Satranç Şampiyonası 1. Gün' },
    { id: 'speed', published: '2026-12-29T21:00:00+00:00', title: 'Speed Chess Şampiyonası XI Blitz Final' },
    { id: 'rapid2', published: '2026-12-27T17:10:00+00:00', title: 'FIDE Dünya Hızlı Satranç Şampiyonası 2. Gün | İstanbul' },
    { id: 'old', published: '2025-12-27T17:10:00+00:00', title: 'FIDE World Rapid Championship 2025' },
  ];

  it('is the newest recording that names rapid or blitz, not another event or another year', () => {
    expect(pickRecording(TR, START)).toBe('blitz1');
    expect(pickRecording(TR.slice(1), START)).toBe('rapid2');
    expect(pickRecording(TR.slice(3), START)).toBeUndefined();
    expect(pickRecording(undefined, START)).toBeUndefined();
  });

  it('skips a stream without commentary and ceremonies', () => {
    const fide: StreamEntry[] = [
      { id: 'silent', published: '2026-12-27T18:00:00+00:00', title: 'World Rapid Championship 2026 | Day 2 | No Commentary' },
      { id: 'opening', published: '2026-12-26T08:00:00+00:00', title: 'World Rapid & Blitz 2026 | Opening Ceremony' },
      { id: 'day1', published: '2026-12-26T18:00:00+00:00', title: '♟ FIDE World Rapid & Blitz Championships 2026 | Day 1' },
    ];
    expect(pickRecording(fide, START, SILENT)).toBe('day1');
  });

  it('counts the breaks between rounds as playing time, but not the night', () => {
    const at = (h: number) => START + h * 3_600_000;
    const rounds = [
      { startsAt: at(11), finished: true },
      { startsAt: at(12), finished: false },
      { startsAt: at(35), finished: false },
    ];
    expect(isPlayingTime(rounds, at(11.9))).toBe(true);
    expect(isPlayingTime([rounds[0], rounds[2]], at(20))).toBe(false);
    expect(isPlayingTime([{ startsAt: at(12), ongoing: true }], at(20))).toBe(true);
  });

  it('never swaps a video that may be playing, and goes live when the rounds begin', () => {
    const c = { channelId: 'a' };
    const first = nextEventVideo(undefined, { ...c, playing: false });
    expect(first).toEqual({ channelId: 'a', video: undefined, live: false });
    // the list of recordings arrives a moment later
    const night = nextEventVideo(first, { ...c, playing: false, recording: 'day1' });
    expect(night.video).toBe('day1');
    expect(nextEventVideo(night, { ...c, playing: false, recording: 'other' })).toBe(night);
    expect(nextEventVideo(night, { ...c, playing: true, recording: 'day1', paused: true })).toBe(night);
    const live = nextEventVideo(night, { ...c, playing: true, recording: 'day1' });
    expect(live).toEqual({ channelId: 'a', live: true });
    // after the last round the live stream stays on
    expect(nextEventVideo(live, { ...c, playing: false, recording: 'day2' })).toBe(live);
    // another channel starts anew
    expect(nextEventVideo(live, { channelId: 'b', playing: false, recording: 'x' }).video).toBe('x');
  });
});
