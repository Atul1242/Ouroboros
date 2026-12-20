import { describe, expect, it } from 'vitest';
import {
  formatChance,
  formatDelay,
  formatIst,
  formatIstDate,
  hhmmToMinutes,
} from '../src/lib/format';

describe('format', () => {
  it('formatIst shows Asia/Kolkata 24-hour time', () => {
    expect(formatIst('2026-12-22T08:10:00Z')).toBe('13:40');
    expect(formatIst('2026-12-22T17:15:00.000Z')).toBe('22:45');
    expect(formatIst('2026-12-21T18:40:00Z')).toBe('00:10');
  });

  it('formatIstDate shows the IST calendar day', () => {
    expect(formatIstDate('2026-12-21T19:00:00Z')).toBe('Tue 22 Dec');
  });

  it('formatDelay and formatChance', () => {
    expect(formatDelay(74)).toBe('+74');
    expect(formatDelay(0)).toBe('on time');
    expect(formatChance(0.4234)).toBe('42%');
    expect(formatChance(1.2)).toBe('100%');
  });

  it('hhmmToMinutes counts the day offset', () => {
    expect(hhmmToMinutes('13:40', 0)).toBe(820);
    expect(hhmmToMinutes('00:40', 1)).toBe(1480);
  });
});
