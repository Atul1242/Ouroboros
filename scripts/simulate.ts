/**
 * Prints a Fog Replay scenario as a timeline table.
 * Usage: npm run simulate -- fog-classic [stepMin]
 */
import { simulate } from '@ouroboros/core';
import { SCENARIO_IDS, getScenario, scenarioSimInput } from '@ouroboros/data';

const id = process.argv[2] ?? 'fog-classic';
const stepArg = process.argv[3];
const scenario = getScenario(id);
if (!scenario) {
  console.error(`Unknown scenario "${id}". Try one of: ${SCENARIO_IDS.join(', ')}`);
  process.exit(1);
}

const ist = (iso: string): string =>
  new Date(Date.parse(iso) + 330 * 60_000).toISOString().slice(11, 16);
const pad = (v: string | number, n: number): string => String(v).padEnd(n);

const steps = simulate(scenarioSimInput(id, stepArg ? Number(stepArg) : undefined));

console.log(`${scenario.title} (${scenario.id})`);
console.log(scenario.story);
console.log('');
console.log(
  `${pad('IST', 7)}${pad('state', 15)}${pad('p', 6)}${pad('ETA1', 7)}${pad('walk', 6)}${pad('slack', 7)}${pad('σ', 6)}alert`,
);
for (const { at, assessment: a, decision: d } of steps) {
  const alert = d.send ? `${d.kind ?? ''} ✉` : `(${d.reason})`;
  console.log(
    `${pad(ist(at), 7)}${pad(a.state, 15)}${pad(a.pConnect.toFixed(2), 6)}${pad(ist(a.eta1), 7)}${pad(a.walkMin, 6)}${pad(a.slackMin, 7)}${pad(a.sigmaMin.toFixed(1), 6)}${alert}`,
  );
}
const sent = steps.filter((s) => s.decision.send).map((s) => s.decision.kind);
console.log('');
console.log(
  `Final: ${steps.at(-1)?.assessment.state ?? '-'} · alerts: ${sent.join(', ') || 'none'}`,
);
