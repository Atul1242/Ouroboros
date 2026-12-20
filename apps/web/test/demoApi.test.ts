import { CreateTripResponseSchema, TripViewResponseSchema } from '@ouroboros/contracts';
import { listScenarios } from '@ouroboros/data';
import { beforeEach, describe, expect, it } from 'vitest';
import { handleDemoRequest } from '../src/demo/demoApi';

const call = (method: string, path: string, body?: unknown, editToken?: string) =>
  handleDemoRequest(
    method,
    new URL(`http://demo.test/Ouroboros${path}`),
    body === undefined ? undefined : JSON.stringify(body),
    editToken ? { 'x-edit-token': editToken } : {},
  );

const EXPECT: Record<string, { alerts: string[]; final: string }> = {
  'fog-classic': { alerts: ['AT_RISK', 'LIKELY_MISSED', 'MISSED'], final: 'MISSED' },
  'both-late': { alerts: [], final: 'CONNECTED' },
  'gone-quiet': { alerts: ['DATA_QUIET'], final: 'CONNECTED' },
  recovery: { alerts: ['AT_RISK', 'BACK_ON_TRACK'], final: 'CONNECTED' },
};

beforeEach(() => localStorage.clear());

describe('browser demo API', () => {
  it.each(listScenarios().map((s) => [s.id, s] as const))(
    'plays %s to the same alerts and ending as the backend',
    (id, scenario) => {
      const created = call('POST', '/api/trips', {
        journeyDate: scenario.journeyDate,
        legs: scenario.legs,
        mode: 'REPLAY',
        scenarioId: id,
        emails: ['qa@example.com'],
      });
      expect(created.status).toBe(201);
      const { tripId, editToken, viewToken } = CreateTripResponseSchema.parse(created.body);
      call('POST', `/api/trips/${tripId}/replay`, { action: 'pause' }, editToken);

      let status = 'ACTIVE';
      for (let i = 0; i < 200 && status === 'ACTIVE'; i++) {
        const r = call(
          'POST',
          `/api/trips/${tripId}/replay`,
          { action: 'step', value: 5 },
          editToken,
        );
        if (r.status === 409) break;
        status = TripViewResponseSchema.parse(r.body).status;
      }
      const v = TripViewResponseSchema.parse(
        call('GET', `/api/trips/${tripId}?t=${viewToken}`).body,
      );
      expect(v.status).toBe('DONE');
      expect(v.assessment?.state).toBe(EXPECT[id]?.final);
      expect(v.alerts.map((a) => a.kind)).toEqual(EXPECT[id]?.alerts);
      const outbox = call('GET', '/api/dev/outbox').body as { tripId: string; subject: string }[];
      expect(outbox.filter((e) => e.tripId === tripId)).toHaveLength(
        EXPECT[id]?.alerts.length ?? -1,
      );
    },
  );

  it('enforces tokens, validation and limits like the real API', () => {
    const base = {
      journeyDate: '2026-12-22',
      legs: [
        { trainNo: '99101', from: 'CDG', to: 'NDLS' },
        { trainNo: '99201', from: 'NDLS', to: 'PRYJ' },
      ],
    };
    expect(call('POST', '/api/trips', { ...base, extra: 1 }).status).toBe(400);
    expect(
      call('POST', '/api/trips', {
        ...base,
        legs: [base.legs[0], { trainNo: '99201', from: 'GZB', to: 'PRYJ' }],
      }).status,
    ).toBe(400);
    const { tripId, editToken, viewToken } = CreateTripResponseSchema.parse(
      call('POST', '/api/trips', base).body,
    );
    expect(call('GET', `/api/trips/${tripId}?t=bad`).status).toBe(403);
    expect(call('GET', `/api/trips/${tripId}?t=${viewToken}`).status).toBe(200);
    expect(call('POST', `/api/trips/${tripId}/replay`, { action: 'pause' }, editToken).status).toBe(
      409,
    );
    expect(call('DELETE', `/api/trips/${tripId}`, undefined, editToken).status).toBe(204);
    expect(call('GET', '/api/nope').status).toBe(404);
  });
});
