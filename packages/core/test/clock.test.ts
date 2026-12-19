import { describe, expect, it } from 'vitest';
import { toRealDelayMin, virtualNow, type TripClock } from '../src/index.js';

const replay = (overrides: Partial<Extract<TripClock, { mode: 'REPLAY' }>> = {}): TripClock => ({
  mode: 'REPLAY',
  scenarioId: 'fog-classic',
  simEpoch: '2026-12-22T06:00:00.000Z',
  startedAt: '2026-12-19T10:00:00.000Z',
  speed: 10,
  offsetMin: 0,
  ...overrides,
});

describe('virtualNow', () => {
  it('returns the real time for live trips', () => {
    const real = new Date('2026-12-19T10:05:00.000Z');
    expect(virtualNow({ mode: 'LIVE' }, real).toISOString()).toBe(real.toISOString());
  });

  it('runs replay time at `speed` × real time from simEpoch', () => {
    const real = new Date('2026-12-19T10:03:00.000Z'); // 3 real minutes later
    expect(virtualNow(replay(), real).toISOString()).toBe('2026-12-22T06:30:00.000Z');
  });

  it('adds manual step offsets', () => {
    const real = new Date('2026-12-19T10:00:00.000Z');
    expect(virtualNow(replay({ offsetMin: 5 }), real).toISOString()).toBe(
      '2026-12-22T06:05:00.000Z',
    );
  });

  it('freezes while paused', () => {
    const clock = replay({ pausedAt: '2026-12-19T10:01:00.000Z' });
    const later = new Date('2026-12-19T11:00:00.000Z');
    expect(virtualNow(clock, later).toISOString()).toBe('2026-12-22T06:10:00.000Z');
  });

  it('never goes before simEpoch if real time is before startedAt', () => {
    const early = new Date('2026-12-19T09:00:00.000Z');
    expect(virtualNow(replay(), early).toISOString()).toBe('2026-12-22T06:00:00.000Z');
  });
});

describe('toRealDelayMin', () => {
  it('keeps live delays as-is (floored at 1)', () => {
    expect(toRealDelayMin({ mode: 'LIVE' }, 15)).toBe(15);
    expect(toRealDelayMin({ mode: 'LIVE' }, 0)).toBe(1);
  });

  it('divides replay delays by speed and floors at 1 real minute', () => {
    expect(toRealDelayMin(replay({ speed: 10 }), 15)).toBe(2);
    expect(toRealDelayMin(replay({ speed: 30 }), 2)).toBe(1);
  });
});
