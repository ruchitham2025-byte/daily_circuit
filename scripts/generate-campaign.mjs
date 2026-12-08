import { writeFileSync } from 'node:fs';
import { evaluate } from '../src/client/rules.ts';
import { solveCampaign } from '../src/client/campaignSolver.ts';

const catalogPath = new URL('../src/client/sectors.json', import.meta.url);
const chapters = [
  'Voltage Drop & Line Loss',
  'Active Repeaters & Power Rails',
  'Parallel Bus & Shared Trunks',
  'Fault Isolation & Clearance',
  'PCB Architecture & Steiner Optimization',
];
const labNotes = [
  "Ohm's Law: long traces lose voltage.",
  'Boosters restore fading power rails.',
  'Split near loads to share one bus.',
  'A live fault traps the direct route; take the safe detour.',
  'Bridge crossings; share trunks to save copper.',
];
const titles = [
  ['First Spark', 'Down the Rail', 'Last Safe Volt', 'Around the Block', 'Long Lead', 'Lateral Move', 'Three-Link', 'Blind Corner', 'Dogleg', 'Last Volt', 'Slow Burn', 'Copper Trail', 'Split Junction', 'North Loop', "Spark's Spiral"],
  ['Relay Station', 'Vertical Relay', 'Return Signal', 'Outpost', 'Over the Ridge', 'Twin Loads', 'Cascade', 'Parallel Feed', 'Sidecar', 'Double Duty', 'Recharge Ridge', 'Twin Boost', 'Long Haul', 'Charge Relay', "Spark's Relay Spiral"],
  ['Red Herring', 'False Alley', 'Tripwire', 'Close Quarters', 'Firewall', 'Hot Lane', 'Live Edge', 'Hair Trigger', 'Dead Short', 'Safety Margin', 'False Bridge', 'Hazard Weave', 'Forked Current', 'Shared Lane', 'Redline Run'],
  ['Running on Empty', 'Thin Signal', 'Charge Reserve', 'Line Loss', 'Drop Zone', 'Critical Load', 'Voltage Cliff', 'Faraday Run', 'End of the Line', 'Brownout', 'One-Way Street', 'Reverse Proof', 'Gatekeeper', 'Diode Chain', 'Final Threshold'],
  ['Backbone', 'Three-Way Deal', 'Power Bargain', 'Tight Ledger', 'Common Ground', 'Mainline', 'Shared Custody', 'Budget Braid', 'City Grid', 'Final Current', 'Cross Current', 'Bridgework', 'Three-Branch Grid', 'Conduit Commons', 'Master Grid'],
];
const costBands = [
  [30, 75],
  [65, 115],
  [95, 155],
  [130, 220],
  [140, 300],
];

function rng(seed) {
  return (limit) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((seed / 2 ** 32) * limit);
  };
}

function obstacleDistance(size, source, target, blocked) {
  const queue = [[source, 0]];
  const visited = new Set([source]);
  for (let cursor = 0; cursor < queue.length; cursor++) {
    const [index, distance] = queue[cursor];
    if (index === target) return distance;
    const row = Math.floor(index / size);
    const column = index % size;
    for (const [nextRow, nextColumn] of [
      [row - 1, column],
      [row, column + 1],
      [row + 1, column],
      [row, column - 1],
    ]) {
      if (nextRow < 0 || nextRow >= size || nextColumn < 0 || nextColumn >= size) continue;
      const next = nextRow * size + nextColumn;
      if (blocked.has(next) || visited.has(next)) continue;
      visited.add(next);
      queue.push([next, distance + 1]);
    }
  }
  return Infinity;
}

function hasHazardDetour({ size, source, targets, walls, hazards }) {
  const wallCells = new Set(walls);
  const unsafeCells = new Set([...walls, ...hazards]);
  return targets.some(({ index }) => {
    const unsafeDistance = obstacleDistance(size, source, index, wallCells);
    const safeDistance = obstacleDistance(size, source, index, unsafeCells);
    return safeDistance > unsafeDistance;
  });
}

function geometryKey({
  size,
  source,
  targets,
  boosters,
  walls,
  hazards,
  diodes = [],
  requiredParts = [],
}) {
  return Array.from({ length: 8 }, (_, symmetry) => {
    const transformPoint = (x, y) => {
      if (symmetry >= 4) x = size - 1 - x;
      for (let i = 0; i < symmetry % 4; i++) [x, y] = [size - 1 - y, x];
      return { x, y };
    };
    const transform = (index) => {
      let x = index % size;
      let y = Math.floor(index / size);
      ({ x, y } = transformPoint(x, y));
      return y * size + x;
    };
    const transformDirection = (direction) => {
      const vectors = [[0, -1], [1, 0], [0, 1], [-1, 0]];
      let [dx, dy] = vectors[direction] ?? [0, -1];
      if (symmetry >= 4) dx = -dx;
      for (let i = 0; i < symmetry % 4; i++) [dx, dy] = [-dy, dx];
      return vectors.findIndex(([x, y]) => x === dx && y === dy);
    };
    const sort = (values) => values.sort((a, b) => a - b);
    return JSON.stringify([
      size,
      transform(source),
      targets.map(({ index, voltage }) => [transform(index), voltage]).sort((a, b) => a[0] - b[0]),
      sort(boosters.map(transform)),
      sort(walls.map(transform)),
      sort(hazards.map(transform)),
      diodes.map(({ index, rotation }) => [transform(index), transformDirection(rotation)])
        .sort((a, b) => a[0] - b[0]),
      requiredParts.slice().sort((a, b) => a - b),
    ]);
  }).sort()[0];
}

const seen = new Set();
const handTunedLevels = new Map([
  [1, {
    size: 5, source: 6, targets: [{ index: 8, voltage: 3 }],
    boosters: [], walls: [], hazards: [], labNote: 'One tile costs one volt; bridge this gap with a straight trace.',
  }],
  [2, {
    size: 5, source: 2, targets: [{ index: 12, voltage: 3 }],
    boosters: [], walls: [], hazards: [], labNote: 'Each tile drops a volt; count the steps to the receiver.',
  }],
  [3, {
    size: 5, source: 10, targets: [{ index: 14, voltage: 1 }],
    boosters: [], walls: [], hazards: [], labNote: 'Follow the rail carefully; the receiver needs the last volt.',
  }],
  [6, {
    size: 6, source: 14,
    targets: [{ index: 12, voltage: 3 }, { index: 16, voltage: 3 }],
    boosters: [], walls: [], hazards: [], labNote: 'Two nearby loads can each use a short, clean trace.',
  }],
  [7, {
    size: 6, source: 7,
    targets: [{ index: 19, voltage: 3 }, { index: 9, voltage: 3 }],
    boosters: [], walls: [], hazards: [], labNote: 'Place one short trace for each receiver.',
  }],
  [8, {
    size: 6, source: 14,
    targets: [{ index: 12, voltage: 1 }, { index: 16, voltage: 3 }],
    boosters: [], walls: [13], hazards: [], labNote: 'One blocked socket makes the left route lose extra voltage.',
  }],
  [15, {
    size: 7, source: 24, targets: [{ index: 26, voltage: 1 }],
    boosters: [], walls: [25, 23, 31, 32, 33, 10, 16, 30], hazards: [],
    labNote: "Spark's spiral leaves just enough voltage for the final receiver.",
  }],
  [16, {
    size: 6, source: 0, targets: [{ index: 5, voltage: 3 }],
    boosters: [3], walls: [], hazards: [], labNote: 'A repeater restores 5V when a long rail would fade out.',
  }],
  [17, {
    size: 6, source: 0, targets: [{ index: 30, voltage: 2 }],
    boosters: [12], walls: [], hazards: [], labNote: 'Route through the repeater before the receiver loses power.',
  }],
  [18, {
    size: 6, source: 6, targets: [{ index: 30, voltage: 3 }],
    boosters: [18], walls: [], hazards: [], labNote: 'The booster resets voltage; place it on the long rail.',
  }],
  [30, {
    size: 7, source: 24, targets: [{ index: 34, voltage: 2 }],
    boosters: [19], walls: [25, 32, 27, 20, 13], hazards: [],
    labNote: "Spark's relay spiral restores power before the final stretch.",
  }],
]);

function makeHandTunedLevel(id) {
  const design = handTunedLevels.get(id);
  if (!design) return undefined;
  const chapter = Math.ceil(id / 15);
  const puzzle = {
    size: design.size,
    source: design.source,
    targets: design.targets,
    boosters: design.boosters,
    walls: design.walls,
    hazards: design.hazards,
    diodes: [],
    requiredParts: [],
  };
  const solution = solveCampaign(puzzle);
  if (
    !solution ||
    solution.placements.some((placement) => placement.type === 3) ||
    solution.placements.some((placement) => placement.type === 4)
  ) {
    throw new Error(`Hand-tuned sector ${id} is not a simple, solver-proven intro.`);
  }
  const result = evaluate(puzzle, solution.placements);
  if (
    result.hazardPowered ||
    !result.receivers.every(({ met }) => met) ||
    result.hardwareCost !== solution.cost
  ) {
    throw new Error(`Hand-tuned sector ${id} failed independent circuit evaluation.`);
  }
  const key = geometryKey(puzzle);
  if (seen.has(key)) throw new Error(`Hand-tuned sector ${id} duplicates a layout.`);
  seen.add(key);
  return {
    id,
    mode: 'campaign',
    title: `${chapters[chapter - 1]} · ${titles[chapter - 1][(id - 1) % 15]}`,
    date: `SECTOR ${String(id).padStart(2, '0')}`,
    targetCost: solution.cost,
    difficulty: `TIER ${chapter}`,
    labNote: design.labNote,
    ...puzzle,
  };
}

function makeLevel(id) {
  const handTuned = makeHandTunedLevel(id);
  if (handTuned) return handTuned;
  const chapter = Math.ceil(id / 15);
  const slot = (id - 1) % 15;
  const size =
    chapter === 1
      ? slot < 5 ? 5 : slot < 14 ? 6 : 7
      : chapter === 2
        ? slot < 14 ? 6 : 7
        : chapter === 3
          ? slot < 5 ? 6 : 7
          : chapter === 4
            ? 7
            : slot < 5 ? 7 : 8;
  const receivers =
    chapter === 1
      ? slot >= 8 ? 2 : 1
      : chapter === 2
        ? slot < 8
          ? 1
          : 2
        : chapter === 3
          ? 2
          : chapter === 4
            ? slot < 5
              ? 2
              : 3
            : 3;
  const wallCount = [
    1 + Math.floor(slot * 2 / 15),
    2 + Math.floor(slot * 3 / 15),
    3 + Math.floor(slot * 4 / 15),
    5 + Math.floor(slot * 4 / 15),
    6 + Math.floor(slot * 5 / 15),
  ][chapter - 1];
  const hazardCount = [
    0,
    0,
    0,
    3 + Math.floor(slot * 2 / 15),
    4 + Math.floor(slot * 3 / 15),
  ][chapter - 1];
  const [min, max] = costBands[chapter - 1];
  const floor =
    id === 75
      ? 175
      : chapter === 1 || chapter === 4
        ? min
        : min + Math.floor(slot / 4) * 5;
  const next = rng(842713 + id * 19237);
  const attemptLimit = chapter === 3 ? 100000 : id >= 46 ? 180000 : 36000;
  const rejected = {
    unreachable: 0,
    hazardClearance: 0,
    hazardDetour: 0,
    noSolution: 0,
    costBand: 0,
  };
  const distance = (a, b) =>
    Math.abs((a % size) - (b % size)) +
    Math.abs(Math.floor(a / size) - Math.floor(b / size));
  for (let attempt = 0; attempt < attemptLimit; attempt++) {
    const pool = Array.from({ length: size ** 2 }, (_, i) => i);
    for (let i = pool.length - 1; i > 0; i--) {
      const j = next(i + 1);
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    const source = pool.shift();
    const boosterCount = [
      0,
      slot < 8 ? 1 : 2,
      slot < 8 ? 1 : 2,
      2,
      slot >= 10 ? 3 : 2,
    ][chapter - 1];
    const boosters = pool.splice(0, boosterCount);
    const targets = pool
      .splice(0, receivers)
      .map((index) => ({
        index,
        voltage: 1 + next(chapter === 1 || id >= 44 ? 3 : 4),
      }));
    if (
      targets.some(({ index, voltage }) =>
        [source, ...boosters].every((hub) => distance(index, hub) > 5 - voltage)
      )
    ) {
      rejected.unreachable += 1;
      continue;
    }
    const walls = pool.splice(0, wallCount);
    const hazards = pool.splice(0, hazardCount);
    if (
      chapter === 1 &&
      !targets.some(
        ({ index }) =>
          obstacleDistance(size, source, index, new Set(walls)) >
          distance(source, index)
      )
    )
      continue;
    const diodes = [];
    const hazardClearance = chapter >= 4
      ? [source, ...boosters, ...targets.map(({ index }) => index)]
      : id >= 44
        ? [source, ...targets.map(({ index }) => index)]
        : [source];
    if (
      hazards.some((hazard) =>
        hazardClearance.some((fixed) => distance(hazard, fixed) === 1)
      )
    ) {
      rejected.hazardClearance += 1;
      continue;
    }
    if (chapter >= 4 && !hasHazardDetour({ size, source, targets, walls, hazards })) {
      rejected.hazardDetour += 1;
      continue;
    }
    const puzzle = {
      size,
      source,
      targets,
      boosters,
      walls,
      hazards,
      diodes,
      requiredParts: chapter === 5 ? [3, 4] : [],
    };
    if (
      chapter === 1 &&
      targets.some(({ index }) => distance(source, index) !== 2)
    ) continue;
    if (chapter === 1 && targets.some(({ voltage }) => voltage !== 1)) continue;
    if (chapter === 2 && !targets.some(({ index, voltage }) => distance(source, index) > 5 - voltage)) continue;
    const key = geometryKey(puzzle);
    if (seen.has(key)) continue;
    const solution = solveCampaign(puzzle, max);
    if (!solution) {
      rejected.noSolution += 1;
      continue;
    }
    if (solution.cost < floor || solution.cost > max) {
      rejected.costBand += 1;
      continue;
    }
    if (
      chapter === 1 &&
      solution.placements.filter(({ fixed, type }) => fixed === 'none' && type > 0).length < 3
    ) continue;
    if (
      (chapter <= 2 &&
        solution.placements.some((placement) => placement.type === 3)) ||
      (chapter < 5 &&
        solution.placements.some((placement) => placement.type === 4))
    )
      continue;
    const result = evaluate(puzzle, solution.placements);
    if (
      result.hazardPowered ||
      result.receivers.some(({ met }) => !met) ||
      result.hardwareCost !== solution.cost
    ) {
      throw new Error(`Sector ${id} failed independent circuit evaluation.`);
    }
    if (
      boosters.length > 0 &&
      !boosters.some((index) => result.voltages.has(index)) &&
      !(chapter === 4 && slot < 5)
    )
      continue;
    if (chapter === 2 && solveCampaign({ ...puzzle, boosters: [] }, Infinity)) continue;
    if (chapter === 3 && !solution.placements.some((placement) => placement.type === 3)) continue;
    if (chapter === 3) {
      const separateCost = targets.reduce((total, { index }) => {
        const single = solveCampaign({ ...puzzle, requiredParts: [] }, max, [index]);
        return total + (single?.cost ?? -Infinity);
      }, 0);
      if (separateCost <= solution.cost) continue;
    }
    if (chapter === 4 && slot >= 3 && slot <= 4) {
      const separateCost = targets.reduce((total, { index }) => {
        const single = solveCampaign({ ...puzzle, requiredParts: [] }, max, [index]);
        return total + (single?.cost ?? -Infinity);
      }, 0);
      if (separateCost <= solution.cost) continue;
    }
    if ((chapter === 4 && slot >= 5) || chapter === 5) {
      const usedBoosters = boosters.filter((index) => (result.voltages.get(index) ?? 0) > 0);
      const requiredBoosterCount = chapter === 5 ? boosters.length : 2;
      if (usedBoosters.length < requiredBoosterCount) continue;
      const criticalBoosters = usedBoosters.filter((index) =>
        !solveCampaign({ ...puzzle, boosters: boosters.filter((hub) => hub !== index) }, solution.cost)
      );
      if (criticalBoosters.length < requiredBoosterCount) continue;
    }
    if (chapter === 5) {
      const usesSplitter = solution.placements.some(
        (placement) => placement.fixed === 'none' && placement.type === 3
      );
      const usesBridge = solution.placements.some(
        (placement) => placement.fixed === 'none' && placement.type === 4
      );
      if (!usesSplitter || !usesBridge) continue;
      const separateCost = targets.reduce((total, { index }) => {
        const single = solveCampaign({ ...puzzle, requiredParts: [] }, max, [index]);
        return total + (single?.cost ?? -Infinity);
      }, 0);
      if (separateCost <= solution.cost) continue;
    }
    seen.add(key);
    return {
      id,
      mode: 'campaign',
      title: `${chapters[chapter - 1]} · ${titles[chapter - 1][slot]}`,
      date: `SECTOR ${String(id).padStart(2, '0')}`,
      targetCost: solution.cost,
      difficulty: `TIER ${chapter}`,
      labNote: labNotes[chapter - 1],
      ...puzzle,
    };
  }
  throw new Error(
    `Could not generate a qualifying sector ${id}: ${JSON.stringify(rejected)}.`
  );
}

const generatedCatalog = Array.from({ length: 75 }, (_, index) => {
  const level = makeLevel(index + 1);
  console.log(`Sector ${level.id}: $${level.targetCost}`);
  return level;
});
writeFileSync(catalogPath, `${JSON.stringify(generatedCatalog, null, 2)}\n`);
console.log(
  `Generated and proved optimal costs for ${generatedCatalog.length} campaign sectors.`
);
