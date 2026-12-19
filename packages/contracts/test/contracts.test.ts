import type { Alternative, Assessment } from '@ouroboros/core';
import { describe, expect, expectTypeOf, it } from 'vitest';
import {
  CreateTripRequestSchema,
  ReplayActionRequestSchema,
  type AlternativeDto,
  type AssessmentDto,
} from '../src/index.js';

const validTrip = {
  journeyDate: '2026-12-22',
  legs: [
    { trainNo: '12046', from: 'CDG', to: 'NDLS' },
    { trainNo: '12418', from: 'NDLS', to: 'PRYJ' },
  ],
};

describe('contracts stay in sync with the domain core', () => {
  it('AssessmentDto matches core Assessment', () => {
    expectTypeOf<AssessmentDto>().toEqualTypeOf<Assessment>();
  });

  it('AlternativeDto matches core Alternative', () => {
    expectTypeOf<AlternativeDto>().toEqualTypeOf<Alternative>();
  });
});

describe('CreateTripRequestSchema', () => {
  it('accepts a minimal live trip and applies defaults', () => {
    const parsed = CreateTripRequestSchema.parse(validTrip);
    expect(parsed.profile).toBe('LUGGAGE');
    expect(parsed.mode).toBe('LIVE');
    expect(parsed.emails).toEqual([]);
  });

  it('rejects legs that do not meet at the interchange', () => {
    const bad = {
      ...validTrip,
      legs: [validTrip.legs[0], { trainNo: '12418', from: 'NZM', to: 'PRYJ' }],
    };
    const result = CreateTripRequestSchema.safeParse(bad);
    expect(result.success).toBe(false);
  });

  it('requires scenarioId for replay trips', () => {
    expect(CreateTripRequestSchema.safeParse({ ...validTrip, mode: 'REPLAY' }).success).toBe(false);
    expect(
      CreateTripRequestSchema.safeParse({ ...validTrip, mode: 'REPLAY', scenarioId: 'fog-classic' })
        .success,
    ).toBe(true);
  });

  it('rejects unknown fields and more than 3 emails', () => {
    expect(CreateTripRequestSchema.safeParse({ ...validTrip, extra: 1 }).success).toBe(false);
    const emails = ['a@x.in', 'b@x.in', 'c@x.in', 'd@x.in'];
    expect(CreateTripRequestSchema.safeParse({ ...validTrip, emails }).success).toBe(false);
  });

  it('rejects malformed train numbers and station codes', () => {
    const bad = {
      ...validTrip,
      legs: [
        { trainNo: '12O46', from: 'cdg', to: 'NDLS' },
        { trainNo: '12418', from: 'NDLS', to: 'PRYJ' },
      ],
    };
    expect(CreateTripRequestSchema.safeParse(bad).success).toBe(false);
  });
});

describe('ReplayActionRequestSchema', () => {
  it('accepts each action shape', () => {
    for (const body of [
      { action: 'speed', value: 30 },
      { action: 'step', value: 5 },
      { action: 'pause' },
      { action: 'resume' },
    ]) {
      expect(ReplayActionRequestSchema.safeParse(body).success).toBe(true);
    }
  });

  it('rejects out-of-range speeds', () => {
    expect(ReplayActionRequestSchema.safeParse({ action: 'speed', value: 500 }).success).toBe(
      false,
    );
  });
});
