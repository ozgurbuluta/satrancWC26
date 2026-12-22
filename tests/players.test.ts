import { describe, expect, it } from 'vitest';
import { KNOWN_PLAYERS } from '../src/config';
import { displayName, fedFlag } from '../src/lib/format';
import { fold, ROSTER, rosterPlayer, searchPlayers } from '../src/lib/players';

const found = (q: string) => searchPlayers(q).map(p => p.id);
const [CARLSEN, NEPO, YAGIZ, EDIZ] = ['1503014', '4168119', '44599790', '44507356'];

describe('the starting lists', () => {
  it('hold everyone once, strongest first, the women marked', () => {
    expect(new Set(ROSTER.map(p => p.id)).size).toBe(ROSTER.length);
    expect(ROSTER.length).toBeGreaterThan(380);
    expect(ROSTER[0].id).toBe(CARLSEN);
    expect(rosterPlayer('4130189')).toMatchObject({ women: true, fed: 'TUR' });
    expect(rosterPlayer(YAGIZ)).toMatchObject({ women: false, title: 'GM' });
  });

  it('every Turkish player has a name with its own letters, and the same surname as the list', () => {
    const turkish = ROSTER.filter(p => p.fed === 'TUR');
    expect(turkish.length).toBe(19);
    for (const p of turkish) {
      const known = KNOWN_PLAYERS[p.id];
      expect(known, p.name).toBeDefined();
      const [last, first] = p.name.split(', ');
      expect(fold(known.name)).toBe(fold(`${first} ${last}`));
      expect(fold(known.short)).toBe(fold(last));
    }
    expect(displayName({ name: 'Erdogmus, Yagiz Kaan', fideId: YAGIZ })).toBe('Yağız Kaan Erdoğmuş');
  });

  it('a flag for every country on them; none for players without one', () => {
    for (const fed of new Set(ROSTER.map(p => p.fed!))) expect(!!fedFlag(fed), fed).toBe(!['FID', 'NON'].includes(fed));
  });
});

describe('finding a player', () => {
  it('by the start of any name, in any order, with or without Turkish letters and capitals', () => {
    for (const q of ['yagiz', 'Yağız Kaan', 'YAĞIZ', 'erdogmus', 'ERDOĞMUŞ yağ', 'kaan erd']) expect(found(q), q).toContain(YAGIZ);
    for (const q of ['ediz', 'EDİZ', 'gürel', 'GUREL ediz']) expect(found(q), q).toEqual([EDIZ]);
    expect(found('nepo')).toEqual([NEPO]);
    expect(found('magnus carl')).toEqual([CARLSEN]);
    expect(found('vachier lagrave')).toHaveLength(1);
  });

  it('by country code, and not by the middle of a name', () => {
    expect(found('tur').length).toBeGreaterThanOrEqual(19);
    expect(found('arlsen')).toEqual([]);
    expect(found('zzz')).toEqual([]);
    expect(found('  ').length).toBe(ROSTER.length);
  });
});
