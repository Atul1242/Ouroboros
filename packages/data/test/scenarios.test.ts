import { simulate, type SimStep } from '@ouroboros/core';
import { describe, expect, it } from 'vitest';
import {
  SCENARIO_IDS,
  ScenarioSchema,
  getScenario,
  listScenarios,
  scenarioSimInput,
  scenarioTrip,
  visibilityAt,
} from '../src/index.js';

/** True if `want` appears in `seq` in order (gaps allowed). */
function isSubsequence<T>(want: readonly T[], seq: readonly T[]): boolean {
  let i = 0;
  for (const x of seq) if (i < want.length && x === want[i]) i++;
  return i === want.length;
}

/** Collapse consecutive duplicates (for readable failure messages). */
const runs = (steps: SimStep[]) =>
  steps.map((s) => s.assessment.state).filter((s, i, a) => i === 0 || a[i - 1] !== s);

describe('scenario data', () => {
  it('lists the four scenarios with summaries', () => {
    const list = listScenarios();
    expect(list.map((s) => s.id)).toEqual([...SCENARIO_IDS]);
    for (const s of list) {
      expect(s.journeyDate).toBe('2026-12-22');
      expect(s.legs).toEqual([
        { trainNo: '99101', from: 'CDG', to: 'NDLS' },
        { trainNo: '99201', from: 'NDLS', to: 'PRYJ' },
      ]);
    }
    expect(getScenario('nope')).toBeUndefined();
  });

  it('normalizes timestamps to UTC ISO and validates', () => {
    const s = getScenario('fog-classic');
    expect(s?.simEpoch).toBe('2026-12-22T04:20:00.000Z');
    for (const o of s?.observations ?? []) expect(o.at).toMatch(/Z$/);
    expect(() => ScenarioSchema.parse({ ...s, profile: 'HEAVY' })).toThrow();
  });

  it('resolves legs from the timetable', () => {
    const s = getScenario('recovery');
    if (!s) throw new Error('missing');
    const trip = scenarioTrip(s);
    expect(trip.interchange).toBe('NDLS');
    expect(trip.legs[0].schedArr).toBe('2026-12-22T08:10:00.000Z');
    expect(trip.legs[1].schedDep).toBe('2026-12-22T09:40:00.000Z');
  });

  it('visibilityAt returns the latest entry at or before t', () => {
    const s = {
      visibility: [
        { from: '2026-12-22T04:00:00.000Z', metres: 150 },
        { from: '2026-12-22T06:00:00.000Z', metres: 600 },
      ],
    };
    expect(visibilityAt(s, new Date('2026-12-22T03:59:00Z'))).toBeNull();
    expect(visibilityAt(s, new Date('2026-12-22T05:00:00Z'))).toBe(150);
    expect(visibilityAt(s, new Date('2026-12-22T06:00:00Z'))).toBe(600);
  });
});

describe.each(SCENARIO_IDS)('scenario %s', (id) => {
  const scenario = getScenario(id);
  if (!scenario) throw new Error(`missing scenario ${id}`);
  const { expect: want } = scenario;

  it.each([
    ['stepMin 3', 3],
    ['production cadence', undefined],
  ] as const)('meets its expectations with %s', (_label, stepMin) => {
    const steps = simulate(scenarioSimInput(id, stepMin));
    const states = steps.map((s) => s.assessment.state);
    const alerts = steps.filter((s) => s.decision.send).map((s) => s.decision.kind);

    expect(isSubsequence(want.statesInOrder, states), `states: ${runs(steps).join(' → ')}`).toBe(
      true,
    );
    expect(states.at(-1)).toBe(want.finalState);
    expect(alerts).toEqual(want.alertsInOrder);
    for (const k of want.alertsNever) expect(alerts).not.toContain(k);

    // Every sent alert has a unique dedupe key.
    const keys = steps.filter((s) => s.decision.send).map((s) => s.decision.dedupeKey);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe('scenario story details', () => {
  it('both-late never goes past WATCH before connecting', () => {
    const steps = simulate(scenarioSimInput('both-late'));
    for (const s of steps) expect(['ON_TRACK', 'WATCH', 'CONNECTED']).toContain(s.assessment.state);
  });

  it('gone-quiet raises dataQuiet while the train is silent', () => {
    const steps = simulate(scenarioSimInput('gone-quiet', 3));
    expect(steps.some((s) => s.assessment.dataQuiet)).toBe(true);
    expect(steps.some((s) => s.assessment.state === 'MISSED')).toBe(false);
  });
});
