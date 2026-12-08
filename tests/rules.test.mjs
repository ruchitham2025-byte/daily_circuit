import assert from 'node:assert/strict';
import test from 'node:test';
import { clearanceFor, evaluate } from '../src/client/rules.ts';

const createPuzzle = (targets, hazards = []) => ({
  size: 3,
  source: 0,
  targets,
  boosters: [],
  walls: [],
  hazards,
});

const createPlacements = (center, destination) => [
  { type: 4, rotation: 0, fixed: 'source' },
  center,
  destination,
  ...Array.from({ length: 6 }, () => ({
    type: 0,
    rotation: 0,
    fixed: 'none',
  })),
];

test('receiver is met when its voltage exactly matches the requirement', () => {
  const puzzle = createPuzzle([{ index: 2, voltage: 3 }]);
  const placements = createPlacements(
    { type: 1, rotation: 1, fixed: 'none' },
    { type: 4, rotation: 0, fixed: 'target' }
  );

  const result = evaluate(puzzle, placements);
  const receiver = result.receivers.find((candidate) => candidate.index === 2);

  assert.equal(receiver?.voltage, 3);
  assert.equal(receiver?.met, true);
});

test('receiver is unmet when its voltage is short by one volt', () => {
  const puzzle = createPuzzle([{ index: 2, voltage: 4 }]);
  const placements = createPlacements(
    { type: 1, rotation: 1, fixed: 'none' },
    { type: 4, rotation: 0, fixed: 'target' }
  );

  const result = evaluate(puzzle, placements);
  const receiver = result.receivers.find((candidate) => candidate.index === 2);

  assert.equal(receiver?.voltage, 3);
  assert.equal(receiver?.met, false);
});

test('a connected hazard is powered and triggers overload', () => {
  const puzzle = createPuzzle([], [2]);
  const placements = createPlacements(
    { type: 1, rotation: 1, fixed: 'none' },
    { type: 4, rotation: 0, fixed: 'hazard' }
  );

  const result = evaluate(puzzle, placements);

  assert.equal(result.hazardPowered, true);
  assert.equal(result.voltages.get(2), 3);
});

test('hint cost is added to the hardware total', () => {
  const puzzle = createPuzzle([{ index: 2, voltage: 3 }]);
  const placements = createPlacements(
    { type: 1, rotation: 1, fixed: 'none' },
    { type: 4, rotation: 0, fixed: 'target' }
  );

  const result = evaluate(puzzle, placements, 5);

  assert.equal(result.hardwareCost, 10);
  assert.equal(result.totalCost, 15);
});

test('a diode conducts only in its arrow direction', () => {
  const puzzle = {
    size: 3,
    source: 0,
    targets: [{ index: 2, voltage: 3 }],
    boosters: [],
    walls: [3, 4, 5, 6, 7, 8],
    hazards: [],
    diodes: [{ index: 1, rotation: 3 }],
  };
  const placements = [
    { type: 4, rotation: 0, fixed: 'source' },
    { type: 5, rotation: 3, fixed: 'diode' },
    { type: 4, rotation: 0, fixed: 'target' },
    ...Array.from({ length: 6 }, () => ({ type: 0, rotation: 0, fixed: 'wall' })),
  ];

  assert.equal(evaluate(puzzle, placements).receivers[0]?.met, true);
  assert.equal(
    evaluate(
      { ...puzzle, diodes: [{ index: 1, rotation: 1 }] },
      placements.map((placement, index) =>
        index === 1 ? { ...placement, rotation: 1 } : placement
      )
    ).receivers[0]?.met,
    false
  );
});

test('a bridge keeps perpendicular traces on separate channels', () => {
  const puzzle = {
    size: 3,
    source: 1,
    targets: [{ index: 7, voltage: 3 }],
    boosters: [],
    walls: [0, 2, 5, 6, 8],
    hazards: [3],
  };
  const placements = [
    { type: 0, rotation: 0, fixed: 'wall' },
    { type: 4, rotation: 0, fixed: 'source' },
    { type: 0, rotation: 0, fixed: 'wall' },
    { type: 4, rotation: 0, fixed: 'hazard' },
    { type: 4, rotation: 0, fixed: 'none' },
    { type: 0, rotation: 0, fixed: 'wall' },
    { type: 0, rotation: 0, fixed: 'wall' },
    { type: 4, rotation: 0, fixed: 'target' },
    { type: 0, rotation: 0, fixed: 'wall' },
  ];

  const result = evaluate(puzzle, placements);
  assert.equal(result.hazardPowered, false);
  assert.equal(result.receivers[0]?.met, true);
  assert.equal(result.requiredPartsMet, true);
  assert.deepEqual(result.energizedConnections.get(4), [0, 2]);
  const crossingPuzzle = { ...puzzle, requiredParts: [4] };
  const inactiveBridge = evaluate(crossingPuzzle, placements);
  assert.equal(inactiveBridge.requiredPartsMet, false);
  assert.equal(clearanceFor(inactiveBridge), 'routing');
  const withoutBridge = evaluate(crossingPuzzle, placements.map((placement, index) =>
    index === 4 ? { ...placement, type: 1 } : placement
  ));
  assert.equal(withoutBridge.receivers[0]?.met, true);
  assert.equal(clearanceFor(withoutBridge), 'routing');
});
