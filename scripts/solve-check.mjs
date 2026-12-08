import { getCampaignLevels, dailyLayout } from '../src/client/puzzles.ts';
import { evaluate } from '../src/client/rules.ts';
import { solveCampaign } from '../src/client/campaignSolver.ts';

let failures = 0;
let campaignFailures = 0;
const startedAt = performance.now();

for (const level of getCampaignLevels()) {
  const outcome = solveCampaign(level, level.targetCost);
  const solution = outcome?.placements;
  if (!solution) {
    console.error(`FAIL sector ${level.id}: solver did not prove an optimal safe route.`);
    failures += 1;
    campaignFailures += 1;
    continue;
  }

  const result = evaluate(level, solution);
  const valid =
    result.receivers.length > 0 &&
    result.receivers.every((receiver) => receiver.met) &&
    result.requiredPartsMet &&
    !result.hazardPowered &&
    result.hardwareCost === level.targetCost;
  if (!valid) {
    console.error(`FAIL sector ${level.id}: target cost or route did not verify.`);
    failures += 1;
    campaignFailures += 1;
    continue;
  }

  console.log(
    `PASS sector ${String(level.id).padStart(2, '0')}: $${result.hardwareCost}, ` +
      `${result.receivers.length} receiver(s), no overload`
  );
}

const { level: daily } = dailyLayout();
const dailySolution = solveCampaign(daily, daily.targetCost);
if (!dailySolution || dailySolution.cost !== daily.targetCost) {
  console.error('FAIL daily challenge: solver did not prove the target cost.');
  failures += 1;
} else {
  const result = evaluate(daily, dailySolution.placements);
  if (
    result.hazardPowered ||
    !result.requiredPartsMet ||
    result.receivers.some((receiver) => !receiver.met) ||
    result.hardwareCost !== daily.targetCost ||
    solveCampaign(daily, daily.targetCost - 5)
  ) {
    console.error('FAIL daily challenge: safety or optimality did not verify.');
    failures += 1;
  } else {
    console.log(`PASS daily challenge: $${result.hardwareCost}, optimal, no overload`);
  }
}

console.log(
  `Verified ${getCampaignLevels().length - campaignFailures}/${getCampaignLevels().length} campaign sectors and the daily puzzle in ` +
    `${Math.round(performance.now() - startedAt)}ms.`
);

if (failures > 0) process.exitCode = 1;
