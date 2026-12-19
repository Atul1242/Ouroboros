export * from './stations.js';
export * from './timetable.js';

export const SCENARIO_IDS = ['fog-classic', 'both-late', 'gone-quiet', 'recovery'] as const;
export type ScenarioId = (typeof SCENARIO_IDS)[number];
