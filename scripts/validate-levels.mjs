import { dailyLayout, getCampaignLevels } from '../src/client/puzzles.ts';
import { solveCampaign } from '../src/client/campaignSolver.ts';
import { campaignBudget, evaluate } from '../src/client/rules.ts';

const CHAPTER_SIZE = 15;
const MAX_SLACK_BY_CHAPTER = [15, 10, 5, 0, 0];
const warnMode = process.argv.includes('--warn');
const MECHANIC_INTRODUCTIONS = {
  walls: 1,
  boosters: 2,
  hazards: 4,
  multipleReceivers: 1,
  splitters: 3,
  diodes: 4,
  bridges: 5,
};
const levels = getCampaignLevels();
const failures = new Map();
const duplicateGroups = new Map();
const report = [];

function fail(levelId, message) {
  const messages = failures.get(levelId) ?? [];
  messages.push(message);
  failures.set(levelId, messages);
}

function normalizedLayout(level) {
  const transformPoint = (x, y, symmetry) => {
    if (symmetry >= 4) x = level.size - 1 - x;
    for (let turn = 0; turn < symmetry % 4; turn++) {
      [x, y] = [level.size - 1 - y, x];
    }
    return { x, y };
  };
  const transformIndex = (index, symmetry) => {
    const point = transformPoint(
      index % level.size,
      Math.floor(index / level.size),
      symmetry
    );
    return point.y * level.size + point.x;
  };
  const variants = Array.from({ length: 8 }, (_, symmetry) =>
    JSON.stringify([
      level.size,
      transformIndex(level.source, symmetry),
      level.targets
        .map(({ index, voltage }) => [transformIndex(index, symmetry), voltage])
        .sort((left, right) => left[0] - right[0]),
      level.walls.map((index) => transformIndex(index, symmetry)).sort((a, b) => a - b),
    ])
  );
  return variants.sort()[0] ?? '';
}

function naiveIndependentRouteCost(level) {
  const baselineLevel = { ...level, requiredParts: [] };
  let total = 0;
  for (const target of level.targets) {
    const route = solveCampaign(baselineLevel, Infinity, [target.index]);
    if (!route) return Infinity;
    total += route.cost;
  }
  return total;
}

function shortestPathDistance(level, target, blocked) {
  const queue = [[level.source, 0]];
  const visited = new Set([level.source]);
  for (let cursor = 0; cursor < queue.length; cursor += 1) {
    const [index, distance] = queue[cursor];
    if (index === target) return distance;
    const row = Math.floor(index / level.size);
    const column = index % level.size;
    for (const [nextRow, nextColumn] of [
      [row - 1, column],
      [row, column + 1],
      [row + 1, column],
      [row, column - 1],
    ]) {
      if (
        nextRow < 0 ||
        nextRow >= level.size ||
        nextColumn < 0 ||
        nextColumn >= level.size
      ) continue;
      const next = nextRow * level.size + nextColumn;
      if (blocked.has(next) || visited.has(next)) continue;
      visited.add(next);
      queue.push([next, distance + 1]);
    }
  }
  return Infinity;
}

function hasHazardDetour(level) {
  const wallCells = new Set(level.walls);
  const unsafeCells = new Set([...level.walls, ...level.hazards]);
  return level.targets.some(({ index }) =>
    shortestPathDistance(level, index, unsafeCells) >
    shortestPathDistance(level, index, wallCells)
  );
}

function difficultyScore(level, optimalCost) {
  return (
    (level.size - 5) * 2 +
    (level.targets.length - 1) * 3 +
    level.walls.length +
    level.boosters.length * 2 +
    level.hazards.length * 2 +
    (level.diodes?.length ?? 0) * 3 +
    (level.requiredParts?.length ?? 0) * 3 +
    Math.ceil(optimalCost / 25)
  );
}

for (const level of levels) {
  const chapter = Math.floor((level.id - 1) / CHAPTER_SIZE) + 1;
  const chapterMaxSlack = MAX_SLACK_BY_CHAPTER[chapter - 1] ?? 0;
  const limit = campaignBudget(level.id, level.targetCost);
  const slack = limit - level.targetCost;
  const solution = solveCampaign(level, limit);
  const optimalCost = solution?.cost ?? null;

  if (!solution) {
    fail(level.id, `no solution within $${limit} hardware limit`);
  } else if (optimalCost !== level.targetCost) {
    fail(
      level.id,
      `declared target $${level.targetCost} is not optimal ($${optimalCost})`
    );
  }

  const usedMechanics = [];
  if (level.walls.length > 0) usedMechanics.push('walls');
  if (level.boosters.length > 0) usedMechanics.push('boosters');
  if (level.hazards.length > 0) usedMechanics.push('hazards');
  if (level.targets.length > 1) usedMechanics.push('multipleReceivers');
  if (level.diodes?.length) usedMechanics.push('diodes');
  if (level.requiredParts?.includes(3)) usedMechanics.push('splitters');
  if (level.requiredParts?.includes(4)) usedMechanics.push('bridges');
  if (solution?.placements.some((placement) => placement.type === 3)) {
    usedMechanics.push('splitters');
  }
  if (solution?.placements.some((placement) => placement.type === 4)) {
    usedMechanics.push('bridges');
  }
  for (const mechanic of new Set(usedMechanics)) {
    const introducedIn = MECHANIC_INTRODUCTIONS[mechanic];
    if (introducedIn !== undefined && chapter < introducedIn) {
      fail(level.id, `${mechanic} appears before Chapter ${introducedIn}`);
    }
  }

  if (
    chapter === 3 &&
    !solution?.placements.some(
      (placement) => placement.fixed === 'none' && placement.type === 3
    )
  ) {
    fail(level.id, 'Chapter III optimum must use a splitter');
  }
  if ((chapter === 4 || chapter === 5) && !hasHazardDetour(level)) {
    fail(level.id, 'hazards do not trap a shortest receiver route');
  }
  if (chapter === 5) {
    if (!level.requiredParts?.includes(3)) {
      fail(level.id, 'Chapter V must require a splitter');
    }
    if (
      !level.requiredParts?.includes(4) ||
      !solution?.placements.some(
        (placement) => placement.fixed === 'none' && placement.type === 4
      )
    ) {
      fail(level.id, 'Chapter V optimum must require a bridge');
    }
  }

  const signature = normalizedLayout(level);
  const group = duplicateGroups.get(`${chapter}:${signature}`) ?? [];
  group.push(level.id);
  duplicateGroups.set(`${chapter}:${signature}`, group);

  let naiveCost = null;
  if (
    solution &&
    (chapter === 3 ||
      chapter === 5 ||
      (chapter === 4 && level.id >= 49 && level.id <= 50))
  ) {
    naiveCost = naiveIndependentRouteCost(level);
    if (optimalCost === naiveCost) {
      fail(
        level.id,
        `optimal cost equals naive independent-route cost ($${optimalCost})`
      );
    }
  }

  if (slack < 0 || slack > chapterMaxSlack) {
    fail(
      level.id,
      `limit slack $${slack} is outside Chapter ${chapter}'s $0–$${chapterMaxSlack} range`
    );
  }

  const score =
    optimalCost === null ? '—' : String(difficultyScore(level, optimalCost));
  report.push({
    id: level.id,
    grid: `${level.size}×${level.size}`,
    receivers: level.targets.length,
    optimal: optimalCost === null ? 'UNSOLVABLE' : `$${optimalCost}`,
    limit: `$${limit}`,
    score,
  });
}

for (const [key, ids] of duplicateGroups) {
  if (ids.length < 2) continue;
  const chapter = key.split(':')[0] ?? '?';
  for (const id of ids) {
    fail(id, `layout signature shared in Chapter ${chapter} by sectors ${ids.join(', ')}`);
  }
}

console.log('SECTOR | GRID | RX | OPTIMAL | LIMIT | DIFFICULTY | STATUS');
for (const row of report) {
  const errors = failures.get(row.id);
  console.log(
    `${String(row.id).padStart(2, '0')} | ${row.grid.padEnd(5)} | ${String(row.receivers).padStart(2)} | ${row.optimal.padEnd(9)} | ${row.limit.padEnd(6)} | ${String(row.score).padStart(10)} | ${errors ? 'FAIL' : 'PASS'}`
  );
}

const day = Math.floor(Date.now() / 86_400_000);
let dailyFailures = 0;
for (let offset = 0; offset < 30; offset += 1) {
  const { level, solution } = dailyLayout(
    new Date((day + offset) * 86_400_000)
  );
  const placements = Array.from({ length: level.size ** 2 }, (_, index) => {
    const diode = level.diodes?.find((candidate) => candidate.index === index);
    const placed = solution.get(index);
    return {
      type: placed?.type ?? (diode ? 5 : 0),
      rotation: placed?.rotation ?? diode?.rotation ?? 0,
      fixed: diode ? 'diode' : 'none',
    };
  });
  const result = evaluate(level, placements);
  if (
    result.hazardPowered ||
    !result.requiredPartsMet ||
    !result.receivers.every(({ met }) => met) ||
    result.hardwareCost !== level.targetCost
  ) {
    dailyFailures += 1;
    console.error(`FAIL daily ${level.date}: solver route did not validate`);
  }
}

for (const [id, messages] of failures) {
  for (const message of messages) {
    console.error(`Sector ${String(id).padStart(2, '0')}: ${message}`);
  }
}

const failedLevels = failures.size;
console.log(
  `Campaign validation: ${levels.length - failedLevels}/${levels.length} passed; ${failedLevels} failed.`
);
console.log(
  `Daily route validation: ${30 - dailyFailures}/30 passed; ${dailyFailures} failed.`
);
if (failedLevels > 0 || dailyFailures > 0) {
  if (warnMode) {
    console.warn('Validation completed in --warn mode; build will continue.');
  } else {
    process.exitCode = 1;
  }
}
