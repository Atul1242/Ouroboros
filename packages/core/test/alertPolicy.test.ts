import { describe, expect, it } from 'vitest';
import { decideAlert, stateVersion, type SentAlert } from '../src/alertPolicy.js';
import type { AlertKind, Assessment, RiskState } from '../src/types.js';
import { ist, istIso, mkAssessment } from './fixtures.js';

const NOW = ist('12:00');
const IN_2H = istIso('14:00');

const h = (...items: [RiskState, number, Partial<Assessment>?][]): Assessment[] =>
  items.map(([s, p, over]) => mkAssessment(s, p, over));

const sentAt = (kind: AlertKind, minutesAgo: number, version = 1): SentAlert => ({
  kind,
  sentAt: new Date(NOW.getTime() - minutesAgo * 60_000).toISOString(),
  stateVersion: version,
});

const decide = (history: Assessment[], sent: SentAlert[] = [], transferAt = IN_2H) =>
  decideAlert({ tripId: 'trip', history, sent, scheduledTransferAt: transferAt, now: NOW });

describe('stateVersion', () => {
  it('is 1 + the number of state changes', () => {
    expect(stateVersion([])).toBe(1);
    expect(stateVersion(h(['WATCH', 0.7], ['AT_RISK', 0.5], ['AT_RISK', 0.5]))).toBe(2);
    expect(stateVersion(h(['ON_TRACK', 0.9], ['WATCH', 0.7], ['AT_RISK', 0.5]))).toBe(3);
  });
});

describe('decideAlert', () => {
  it('1: no history → no send', () => {
    const d = decide([]);
    expect(d).toEqual({ send: false, reason: 'no evaluations yet' });
  });

  it('2: first AT_RISK after WATCH, transfer far away → awaiting confirmation', () => {
    const d = decide(h(['WATCH', 0.7], ['AT_RISK', 0.55]));
    expect(d.send).toBe(false);
    expect(d.reason).toBe('awaiting confirmation');
  });

  it('3: AT_RISK twice in a row → AT_RISK with a versioned dedupe key', () => {
    const d = decide(h(['ON_TRACK', 0.9], ['WATCH', 0.7], ['AT_RISK', 0.55], ['AT_RISK', 0.5]));
    expect(d.send).toBe(true);
    expect(d.kind).toBe('AT_RISK');
    expect(d.dedupeKey).toBe('trip#AT_RISK#3');
  });

  it('4: sudden drop ≥ 0.25 confirms at once', () => {
    const d = decide(h(['ON_TRACK', 0.9], ['AT_RISK', 0.5]));
    expect(d.kind).toBe('AT_RISK');
  });

  it('5: close to the transfer confirms at once', () => {
    const d = decide(h(['WATCH', 0.65], ['AT_RISK', 0.55]), [], istIso('12:25'));
    expect(d.kind).toBe('AT_RISK');
  });

  it('6: AT_RISK already sent → no repeat', () => {
    const d = decide(h(['AT_RISK', 0.5], ['AT_RISK', 0.5], ['AT_RISK', 0.5]), [
      sentAt('AT_RISK', 30),
    ]);
    expect(d.send).toBe(false);
  });

  it('7: LIKELY_MISSED bypasses the cooldown', () => {
    const d = decide(h(['AT_RISK', 0.5], ['LIKELY_MISSED', 0.2]), [sentAt('AT_RISK', 5)]);
    expect(d.send).toBe(true);
    expect(d.kind).toBe('LIKELY_MISSED');
    expect(d.dedupeKey).toBe('trip#LIKELY_MISSED#2');
  });

  it('8: MISSED once, then never again', () => {
    const history = h(['AT_RISK', 0.5], ['LIKELY_MISSED', 0.2], ['MISSED', 0]);
    const sent = [sentAt('AT_RISK', 40), sentAt('LIKELY_MISSED', 2)];
    const d = decide(history, sent);
    expect(d.kind).toBe('MISSED');
    expect(decide(history, [...sent, sentAt('MISSED', 1)]).send).toBe(false);
  });

  it('9: back on track after an AT_RISK alert → BACK_ON_TRACK', () => {
    const d = decide(h(['AT_RISK', 0.5], ['WATCH', 0.7], ['ON_TRACK', 0.9], ['ON_TRACK', 0.95]), [
      sentAt('AT_RISK', 30),
    ]);
    expect(d.kind).toBe('BACK_ON_TRACK');
  });

  it('10: no BACK_ON_TRACK if we never alerted', () => {
    const d = decide(h(['ON_TRACK', 0.9], ['ON_TRACK', 0.95]));
    expect(d.send).toBe(false);
    expect(d.reason).toBe('nothing new to say');
  });

  it('11: a new episode after BACK_ON_TRACK can alert AT_RISK again, with a new key', () => {
    const history = h(
      ['AT_RISK', 0.5],
      ['AT_RISK', 0.5],
      ['ON_TRACK', 0.9],
      ['ON_TRACK', 0.9],
      ['AT_RISK', 0.5],
      ['AT_RISK', 0.45],
    );
    const d = decide(history, [sentAt('AT_RISK', 90, 1), sentAt('BACK_ON_TRACK', 40, 2)]);
    expect(d.kind).toBe('AT_RISK');
    expect(d.dedupeKey).toBe('trip#AT_RISK#3');
    expect(d.dedupeKey).not.toBe('trip#AT_RISK#1');
  });

  it('12: WATCH with data quiet → DATA_QUIET', () => {
    const d = decide(h(['WATCH', 0.7, { dataQuiet: true }]));
    expect(d.kind).toBe('DATA_QUIET');
  });

  it('13: DATA_QUIET only once', () => {
    const d = decide(h(['WATCH', 0.7, { dataQuiet: true }]), [sentAt('DATA_QUIET', 30)]);
    expect(d.send).toBe(false);
  });

  it('14: ON_TRACK with data quiet → no send', () => {
    const d = decide(h(['ON_TRACK', 0.9, { dataQuiet: true }]));
    expect(d.send).toBe(false);
  });

  it('15: non-critical alerts respect the cooldown', () => {
    const d = decide(h(['WATCH', 0.7, { dataQuiet: true }]), [sentAt('AT_RISK', 10)]);
    expect(d).toEqual({ send: false, reason: 'cooldown' });
  });

  it('16: max alerts per trip', () => {
    const five = (
      ['AT_RISK', 'BACK_ON_TRACK', 'AT_RISK', 'LIKELY_MISSED', 'DATA_QUIET'] as const
    ).map((k) => sentAt(k, 60));
    const d = decide(h(['MISSED', 0]), five);
    expect(d).toEqual({ send: false, reason: 'max alerts per trip reached' });
  });

  it('always gives a non-empty reason', () => {
    const cases = [
      decide(h(['WATCH', 0.7])),
      decide(h(['ON_TRACK', 0.9], ['AT_RISK', 0.5])),
      decide(h(['MISSED', 0])),
    ];
    for (const d of cases) expect(d.reason.length).toBeGreaterThan(0);
  });
});
