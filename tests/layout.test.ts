import { describe, expect, it } from 'vitest';
import { automaticVideoHeight, panelHeight, panelLeast } from '../src/lib/layout';

const three = { engine: true, lines: 3, winChance: false };

describe('the video\u2019s height when nobody has set it', () => {
  it('is what its width allows where the column has room for the engine\u2019s lines and the moves too', () => {
    // 480 px wide in a 916 px column (1728 x 1000): 16:9 is 270
    expect(automaticVideoHeight({ width: 480, height: 916 }, three)).toBe(270);
    expect(automaticVideoHeight({ width: 340, height: 2000 }, three)).toBe(Math.round((340 * 9) / 16));
  });

  it('is lower where the moves would otherwise get less than four rows', () => {
    // the right side dragged to 640 px in a 846 px column: 360 would leave the moves too little
    const h = automaticVideoHeight({ width: 640, height: 846 }, three);
    expect(h).toBeLessThan(360);
    // what is left for the panel holds the engine card (58 + 3 x 39 + 40), the opening (36) and four rows (140)
    expect(846 - (40 + 48 + 44) - h).toBe(58 + 117 + 40 + 36 + 140);
  });

  it('with five lines, as in Özgür\u2019s window, still leaves the moves their four rows', () => {
    // 1803 x 919: the column is 835 px high; the right side at its narrowest, at its default and dragged wide
    const five = { engine: true, lines: 5, winChance: false };
    const card = 58 + 5 * 39 + 40;
    for (const width of [320, 432, 631]) {
      const h = automaticVideoHeight({ width, height: 835 }, five);
      expect(h).toBeGreaterThanOrEqual(Math.min(200, Math.round((width * 9) / 16)));
      expect(835 - (40 + 48 + 44) - h - card - 36).toBeGreaterThanOrEqual(140);
    }
    // at the narrowest the video is not touched at all: its 180 px leave more than enough
    expect(automaticVideoHeight({ width: 320, height: 835 }, five)).toBe(180);
  });

  it('never goes below 200 px, or below what the width allows when that is less', () => {
    expect(automaticVideoHeight({ width: 432, height: 500 }, three)).toBe(200);
    expect(automaticVideoHeight({ width: 320, height: 500 }, three)).toBe(180);
  });

  it('gives more to the video with fewer engine lines, and less with more or with the win chance in the tab', () => {
    const column = { width: 640, height: 846 };
    const base = automaticVideoHeight(column, three);
    expect(automaticVideoHeight(column, { ...three, lines: 1 })).toBeGreaterThan(base);
    expect(automaticVideoHeight(column, { ...three, lines: 5 })).toBeLessThan(base);
    expect(automaticVideoHeight(column, { ...three, winChance: true })).toBeLessThan(base);
    // with the engine switched off its card is a line of text
    expect(automaticVideoHeight(column, { ...three, engine: false })).toBeGreaterThan(base);
  });

  it('depends on nothing but the column and the settings, and is a whole number', () => {
    const a = automaticVideoHeight({ width: 611.5, height: 846.3 }, three);
    expect(Number.isInteger(a)).toBe(true);
    expect(automaticVideoHeight({ width: 611.5, height: 846.3 }, three)).toBe(a);
  });
});

describe('what the panel under the video needs', () => {
  it('is the engine\u2019s lines, the opening and four rows of moves, with the win chance where the tab carries it', () => {
    expect(panelHeight({ engine: true, lines: 3, winChance: false })).toBe(58 + 3 * 39 + 40 + 36 + 140);
    expect(panelHeight({ engine: true, lines: 5, winChance: false })).toBe(58 + 5 * 39 + 40 + 36 + 140);
    expect(panelHeight({ engine: false, lines: 5, winChance: false })).toBe(100 + 36 + 140);
    expect(panelHeight({ engine: true, lines: 3, winChance: true })).toBe(170 + 58 + 3 * 39 + 40 + 36 + 140);
  });

  it('is never given less than that minus a row of moves, however large the video is made', () => {
    for (const lines of [1, 3, 5]) {
      const parts = { engine: true, lines, winChance: false };
      expect(panelLeast(parts)).toBe(panelHeight(parts) - 46);
      // room for the engine card and three rows under the opening
      expect(panelLeast(parts) - (58 + lines * 39 + 40) - 36).toBeGreaterThanOrEqual(94);
    }
  });

  it('agrees with the automatic video height: where the video is lowered for the panel, the panel has what it needs', () => {
    const parts = { engine: true, lines: 5, winChance: false };
    const h = automaticVideoHeight({ width: 631, height: 835 }, parts);
    expect(835 - (40 + 48 + 44) - h).toBe(panelHeight(parts));
  });

  it('a short window where even the lowest video and the panel do not fit: the column is taller than the window', () => {
    // 1280 x 657 with five lines: the window gives the column 573 px
    const parts = { engine: true, lines: 5, winChance: false };
    const h = automaticVideoHeight({ width: 752, height: 573 }, parts);
    expect(h).toBe(200);
    expect(h + (40 + 48 + 44) + panelLeast(parts)).toBeGreaterThan(573);
  });
});
