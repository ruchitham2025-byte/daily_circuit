import assert from 'node:assert/strict';
import test from 'node:test';
import { currentPathSteps } from '../src/client/currentPath.ts';
import { evaluate } from '../src/client/rules.ts';

const emptyGrid = (size) =>
  Array.from({ length: size * size }, () => ({
    type: 0,
    rotation: 0,
    fixed: 'none',
  }));

test('win path follows energized routes through a required bridge without crossing channels', () => {
  const puzzle = {
    size: 5,
    source: 10,
    targets: [
      { index: 14, voltage: 1 },
      { index: 22, voltage: 2 },
    ],
    boosters: [17],
    walls: [],
    hazards: [],
  };
  const grid = emptyGrid(puzzle.size);
  grid[10] = { type: 0, rotation: 0, fixed: 'source' };
  grid[11] = { type: 3, rotation: 3, fixed: 'none' };
  grid[6] = { type: 2, rotation: 1, fixed: 'none' };
  grid[7] = { type: 2, rotation: 2, fixed: 'none' };
  grid[12] = { type: 4, rotation: 0, fixed: 'none' };
  grid[13] = { type: 1, rotation: 1, fixed: 'none' };
  grid[17] = { type: 0, rotation: 0, fixed: 'booster' };
  grid[14] = { type: 0, rotation: 0, fixed: 'target' };
  grid[22] = { type: 0, rotation: 0, fixed: 'target' };

  const result = evaluate(puzzle, grid);
  assert.ok(result.receivers.every(({ met }) => met));
  const path = currentPathSteps(puzzle, grid, result);

  assert.equal(path.get(10), 0);
  assert.equal(path.get(12), 2);
  assert.equal(path.get(14), 4);
  assert.equal(path.get(22), 6);
  assert.equal(path.has(8), false);
});
