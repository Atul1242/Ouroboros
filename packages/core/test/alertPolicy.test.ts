import { describe, expect, it } from 'vitest';
import { decideAlert, stateVersion, type SentAlert } from '../src/alertPolicy.js';
import type { Assessment, RiskState } from '../src/types.js';
import { ist, istIso } from './fixtures.js';

function makeAssessment(state: RiskState, overrides: Partial<Assessment> = {}): Assessment {
  return {
    tripId: 'trip',
    evaluatedAt: istIso('12:00'),
    state,
    pConnect:
      state === 'ON_TRACK'
        ? 0.92
        : state === 'WATCH'
          ? 0.7
          : state === 'AT_RISK'
            ? 0.5
            : state === 'LIKELY_MISSED'
              ? 0.15
              : state === 'CONNECTED'
                ? 1
                : 0,
    eta1: istIso('14:40'),
    etd2: istIso('15:10'),
    walkMin: 15,
    slackMin: 15,
    sigmaMin: 6,
    staleness: { leg1Min: 5, leg2Min: 5 },
    fogLevel: 1,
    dataQuiet: false,
    reasons: [],
    ...overrides,
  };
}

function makeSent(kind: SentAlert['kind'], atIst: string, version = 1): SentAlert {
  return { kind, sentAt: istIso(atIst), stateVersion: version };
}

describe('stateVersion', () => {
  it('returns 0 for empty history and increments on each state change', () => {
    expect(stateVersion([])).toBe(0);
    expect(stateVersion([makeAssessment('ON_TRACK')])).toBe(1);
    expect(stateVersion([makeAssessment('ON_TRACK'), makeAssessment('ON_TRACK')])).toBe(1);
    expect(
      stateVersion([makeAssessment('WATCH'), makeAssessment('AT_RISK'), makeAssessment('AT_RISK')]),
    ).toBe(2);
    expect(
      stateVersion([
        makeAssessment('ON_TRACK'),
        makeAssessment('WATCH'),
        makeAssessment('AT_RISK'),
      ]),
    ).toBe(3);
  });
});

describe('decideAlert', () => {
  const defaultTransferAt = istIso('15:10');
  const now = ist('13:10'); // 2 h before transfer

  it('1. empty history → no send', () => {
    const d = decideAlert({
      tripId: 'trip',
      history: [],
      sent: [],
      scheduledTransferAt: defaultTransferAt,
      now,
    });
    expect(d.send).toBe(false);
    expect(d.reason).toBe('no evaluations yet');
  });

  it('2. WATCH → AT_RISK (p 0.70→0.55) with transfer in 2 h → awaiting confirmation', () => {
    const d = decideAlert({
      tripId: 'trip',
      history: [
        makeAssessment('WATCH', { pConnect: 0.7 }),
        makeAssessment('AT_RISK', { pConnect: 0.55 }),
      ],
      sent: [],
      scheduledTransferAt: defaultTransferAt,
      now,
    });
    expect(d.send).toBe(false);
    expect(d.reason).toBe('awaiting confirmation');
  });

  it('3. WATCH → AT_RISK → AT_RISK → sends AT_RISK with dedupeKey', () => {
    const d = decideAlert({
      tripId: 'trip',
      history: [makeAssessment('WATCH'), makeAssessment('AT_RISK'), makeAssessment('AT_RISK')],
      sent: [],
      scheduledTransferAt: defaultTransferAt,
      now,
    });
    expect(d.send).toBe(true);
    expect(d.kind).toBe('AT_RISK');
    expect(d.dedupeKey).toBe('trip#AT_RISK#2');
  });

  it('4. ON_TRACK (0.90) → AT_RISK (0.50) → sudden drop sends immediately', () => {
    const d = decideAlert({
      tripId: 'trip',
      history: [
        makeAssessment('ON_TRACK', { pConnect: 0.9 }),
        makeAssessment('AT_RISK', { pConnect: 0.5 }),
      ],
      sent: [],
      scheduledTransferAt: defaultTransferAt,
      now,
    });
    expect(d.send).toBe(true);
    expect(d.kind).toBe('AT_RISK');
  });

  it('5. WATCH → AT_RISK with transfer in 25 min → actionable deadline sends immediately', () => {
    const d = decideAlert({
      tripId: 'trip',
      history: [
        makeAssessment('WATCH', { pConnect: 0.7 }),
        makeAssessment('AT_RISK', { pConnect: 0.55 }),
      ],
      sent: [],
      scheduledTransferAt: defaultTransferAt,
      now: ist('14:45'), // 25 min before 15:10
    });
    expect(d.send).toBe(true);
    expect(d.kind).toBe('AT_RISK');
  });

  it('6. AT_RISK ×3 after AT_RISK already sent → no send', () => {
    const d = decideAlert({
      tripId: 'trip',
      history: [makeAssessment('AT_RISK'), makeAssessment('AT_RISK'), makeAssessment('AT_RISK')],
      sent: [makeSent('AT_RISK', '12:50')],
      scheduledTransferAt: defaultTransferAt,
      now,
    });
    expect(d.send).toBe(false);
  });

  it('7. LIKELY_MISSED bypasses cooldown after AT_RISK 5 min ago', () => {
    const d = decideAlert({
      tripId: 'trip',
      history: [makeAssessment('AT_RISK'), makeAssessment('LIKELY_MISSED')],
      sent: [makeSent('AT_RISK', '13:05')],
      scheduledTransferAt: defaultTransferAt,
      now,
    });
    expect(d.send).toBe(true);
    expect(d.kind).toBe('LIKELY_MISSED');
  });

  it('8. MISSED sends once and never repeats', () => {
    const first = decideAlert({
      tripId: 'trip',
      history: [makeAssessment('LIKELY_MISSED'), makeAssessment('MISSED')],
      sent: [makeSent('AT_RISK', '12:40'), makeSent('LIKELY_MISSED', '13:08')],
      scheduledTransferAt: defaultTransferAt,
      now,
    });
    expect(first.send).toBe(true);
    expect(first.kind).toBe('MISSED');

    const second = decideAlert({
      tripId: 'trip',
      history: [makeAssessment('LIKELY_MISSED'), makeAssessment('MISSED')],
      sent: [
        makeSent('AT_RISK', '12:40'),
        makeSent('LIKELY_MISSED', '13:08'),
        makeSent('MISSED', '13:10'),
      ],
      scheduledTransferAt: defaultTransferAt,
      now: ist('13:30'),
    });
    expect(second.send).toBe(false);
  });

  it('9. AT_RISK → WATCH → ON_TRACK → ON_TRACK sends BACK_ON_TRACK', () => {
    const d = decideAlert({
      tripId: 'trip',
      history: [
        makeAssessment('AT_RISK'),
        makeAssessment('WATCH'),
        makeAssessment('ON_TRACK'),
        makeAssessment('ON_TRACK'),
      ],
      sent: [makeSent('AT_RISK', '12:40')],
      scheduledTransferAt: defaultTransferAt,
      now,
    });
    expect(d.send).toBe(true);
    expect(d.kind).toBe('BACK_ON_TRACK');
  });

  it('10. ON_TRACK → ON_TRACK with no prior alert → no BACK_ON_TRACK', () => {
    const d = decideAlert({
      tripId: 'trip',
      history: [makeAssessment('ON_TRACK'), makeAssessment('ON_TRACK')],
      sent: [],
      scheduledTransferAt: defaultTransferAt,
      now,
    });
    expect(d.send).toBe(false);
  });

  it('11. after BACK_ON_TRACK, a new confirmed AT_RISK starts a new episode and alerts again', () => {
    const d = decideAlert({
      tripId: 'trip',
      history: [
        makeAssessment('AT_RISK'),
        makeAssessment('ON_TRACK'),
        makeAssessment('ON_TRACK'),
        makeAssessment('AT_RISK'),
        makeAssessment('AT_RISK'),
      ],
      sent: [makeSent('AT_RISK', '12:00', 1), makeSent('BACK_ON_TRACK', '12:40', 2)],
      scheduledTransferAt: defaultTransferAt,
      now,
    });
    expect(d.send).toBe(true);
    expect(d.kind).toBe('AT_RISK');
    expect(d.dedupeKey).toBe('trip#AT_RISK#3');
  });

  it('12. WATCH with dataQuiet → DATA_QUIET', () => {
    const d = decideAlert({
      tripId: 'trip',
      history: [makeAssessment('WATCH', { dataQuiet: true })],
      sent: [],
      scheduledTransferAt: defaultTransferAt,
      now,
    });
    expect(d.send).toBe(true);
    expect(d.kind).toBe('DATA_QUIET');
  });

  it('13. WATCH with dataQuiet when DATA_QUIET already sent → no send', () => {
    const d = decideAlert({
      tripId: 'trip',
      history: [makeAssessment('WATCH', { dataQuiet: true })],
      sent: [makeSent('DATA_QUIET', '12:30')],
      scheduledTransferAt: defaultTransferAt,
      now,
    });
    expect(d.send).toBe(false);
  });

  it('14. ON_TRACK with dataQuiet → no send', () => {
    const d = decideAlert({
      tripId: 'trip',
      history: [makeAssessment('ON_TRACK', { dataQuiet: true })],
      sent: [],
      scheduledTransferAt: defaultTransferAt,
      now,
    });
    expect(d.send).toBe(false);
  });

  it('15. WATCH with dataQuiet inside 15 min cooldown → suppressed with cooldown', () => {
    const d = decideAlert({
      tripId: 'trip',
      history: [makeAssessment('WATCH', { dataQuiet: true })],
      sent: [makeSent('AT_RISK', '13:00')], // 10 min ago
      scheduledTransferAt: defaultTransferAt,
      now,
    });
    expect(d.send).toBe(false);
    expect(d.reason).toBe('cooldown');
  });

  it('16. max alerts per trip (5) suppresses any further alert', () => {
    const d = decideAlert({
      tripId: 'trip',
      history: [makeAssessment('MISSED')],
      sent: [
        makeSent('AT_RISK', '11:00', 1),
        makeSent('BACK_ON_TRACK', '11:20', 2),
        makeSent('DATA_QUIET', '11:40', 3),
        makeSent('AT_RISK', '12:00', 4),
        makeSent('LIKELY_MISSED', '12:20', 5),
      ],
      scheduledTransferAt: defaultTransferAt,
      now,
    });
    expect(d.send).toBe(false);
    expect(d.reason).toBe('max alerts per trip reached');
  });
});
