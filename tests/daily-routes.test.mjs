import assert from 'node:assert/strict';
import test from 'node:test';
import { dailyLayout } from '../src/client/puzzles.ts';
import { evaluate } from '../src/client/rules.ts';
import { solveCampaign } from '../src/client/campaignSolver.ts';

test('366 daily benches use a solver-proven campaign route at its exact target cost', () => {
  for (let day = 0; day < 366; day++) {
    const { level, solution } = dailyLayout(new Date(Date.UTC(2026, 0, day + 1)));
    const grid = Array.from({ length: level.size ** 2 }, (_, index) => {
      const diode = level.diodes?.find((candidate) => candidate.index === index);
      return {
        type: diode ? 5 : 0,
        rotation: diode?.rotation ?? 0,
        fixed: diode ? 'diode' : 'none',
        ...solution.get(index),
      };
    });
    const result = evaluate(level, grid);
    assert.ok(solution.size > 0, level.date);
    assert.ok(result.receivers.length >= 1);
    assert.ok(result.receivers.every(receiver => receiver.met), level.date);
    assert.equal(result.hazardPowered, false, level.date);
    assert.equal(result.totalCost, level.targetCost, level.date);
    assert.equal(solveCampaign(level, level.targetCost)?.cost, level.targetCost, level.date);
    assert.equal(solveCampaign(level, level.targetCost - 5), null, level.date);
  }
});
