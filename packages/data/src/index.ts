/**
 * Static data bundled into Lambdas: seed timetable (illustrative 99xxx trains), station
 * profiles (coordinates from datameet/railways, CC0) and the four Fog Replay scenarios.
 */
export * from './stations.js';
export * from './timetable.js';
export * from './scenarios.js';
export { TIMETABLE_NOTE } from './timetableData.js';

export const SCENARIO_IDS = ['fog-classic', 'both-late', 'gone-quiet', 'recovery'] as const;
export type ScenarioId = (typeof SCENARIO_IDS)[number];
export * from './replay.js';
