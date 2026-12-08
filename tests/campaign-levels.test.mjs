import assert from 'node:assert/strict';
import test from 'node:test';
import { solveCampaign } from '../src/client/campaignSolver.ts';
import { campaignBudget, clearanceFor, evaluate } from '../src/client/rules.ts';
import {
  CAMPAIGN_LEVEL_COUNT,
  DAILY_LEVEL_ID,
  getCampaignLevels,
  getDailyLevel,
  getLevelById,
} from '../src/client/puzzles.ts';

const normalizedLayout = (level) =>
  Array.from({ length: 8 }, (_, symmetry) => {
    const transformPoint = (x, y) => {
      if (symmetry >= 4) x = level.size - 1 - x;
      for (let turn = 0; turn < symmetry % 4; turn++) {
        [x, y] = [level.size - 1 - y, x];
      }
      return { x, y };
    };
    const transform = (index) => {
      const { x, y } = transformPoint(index % level.size, Math.floor(index / level.size));
      return y * level.size + x;
    };
    const vectors = [[0, -1], [1, 0], [0, 1], [-1, 0]];
    const transformRotation = (rotation) => {
      let vector = vectors[rotation];
      if (!vector) return rotation;
      let [x, y] = vector;
      if (symmetry >= 4) x = -x;
      for (let turn = 0; turn < symmetry % 4; turn++) [x, y] = [-y, x];
      return vectors.findIndex(([dx, dy]) => dx === x && dy === y);
    };
    const sort = (values) => values.sort((a, b) => a - b);
    return JSON.stringify([
      level.size,
      transform(level.source),
      level.targets
        .map(({ index, voltage }) => [transform(index), voltage])
        .sort((a, b) => a[0] - b[0]),
      sort(level.boosters.map(transform)),
      sort(level.walls.map(transform)),
      sort(level.hazards.map(transform)),
      (level.diodes ?? [])
        .map(({ index, rotation }) => [transform(index), transformRotation(rotation)])
        .sort((a, b) => a[0] - b[0]),
      [...(level.requiredParts ?? [])].sort((a, b) => a - b),
    ]);
  }).sort()[0];

const hasWallDetour = (level, target) => {
  const blocked = new Set(level.walls);
  const queue = [[level.source, 0]];
  const visited = new Set([level.source]);
  for (let cursor = 0; cursor < queue.length; cursor++) {
    const [index, steps] = queue[cursor];
    if (index === target) {
      const direct = Math.abs(index % level.size - level.source % level.size) +
        Math.abs(Math.floor(index / level.size) - Math.floor(level.source / level.size));
      return steps > direct;
    }
    const row = Math.floor(index / level.size);
    const column = index % level.size;
    for (const [nextRow, nextColumn] of [
      [row - 1, column],
      [row, column + 1],
      [row + 1, column],
      [row, column - 1],
    ]) {
      if (nextRow < 0 || nextRow >= level.size || nextColumn < 0 || nextColumn >= level.size) continue;
      const next = nextRow * level.size + nextColumn;
      if (blocked.has(next) || visited.has(next)) continue;
      visited.add(next);
      queue.push([next, steps + 1]);
    }
  }
  return false;
};

const shortestPathDistance = (level, target, blocked) => {
  const queue = [[level.source, 0]];
  const visited = new Set([level.source]);
  for (let cursor = 0; cursor < queue.length; cursor++) {
    const [index, steps] = queue[cursor];
    if (index === target) return steps;
    const row = Math.floor(index / level.size);
    const column = index % level.size;
    for (const [nextRow, nextColumn] of [
      [row - 1, column],
      [row, column + 1],
      [row + 1, column],
      [row, column - 1],
    ]) {
      if (nextRow < 0 || nextRow >= level.size || nextColumn < 0 || nextColumn >= level.size) continue;
      const next = nextRow * level.size + nextColumn;
      if (blocked.has(next) || visited.has(next)) continue;
      visited.add(next);
      queue.push([next, steps + 1]);
    }
  }
  return Infinity;
};

const hasHazardDetour = (level) => {
  const walls = new Set(level.walls);
  const hazards = new Set([...level.walls, ...level.hazards]);
  return level.targets.some(({ index }) =>
    shortestPathDistance(level, index, hazards) >
    shortestPathDistance(level, index, walls)
  );
};

test('campaign clears enforce hardware budgets, independently of hint cost', () => {
  for (const level of getCampaignLevels()) {
    const solution = solveCampaign(level, level.targetCost);
    assert.ok(solution, `sector ${level.id} must remain clearable`);
    const result = evaluate(level, solution.placements, 10);
    const limit = campaignBudget(level.id, level.targetCost);
    assert.equal(result.requiredPartsMet, true);
    assert.equal(clearanceFor(result, limit), 'clear');
    assert.equal(clearanceFor({ ...result, hardwareCost: limit + 5 }, limit), 'over-budget');
    assert.equal(clearanceFor({ ...result, hazardPowered: true }, limit), 'overload');
    if (level.id >= 46) {
      assert.equal(limit, level.targetCost);
      assert.equal(solveCampaign(level, limit - 5), null);
    }
    if ((level.id >= 51 && level.id <= 60) || level.id >= 61) {
      const indispensable = level.boosters.filter((hub) =>
        !solveCampaign({ ...level, boosters: level.boosters.filter((other) => other !== hub) }, limit)
      );
      assert.ok(indispensable.length >= (level.id >= 61 ? level.boosters.length : 2));
    }
  }
});

test('campaign catalog contains 75 ordered, structurally valid sectors', () => {
  const levels = getCampaignLevels();

  assert.equal(levels.length, CAMPAIGN_LEVEL_COUNT);
  assert.deepEqual(
    levels.map((level) => level.id),
    Array.from({ length: CAMPAIGN_LEVEL_COUNT }, (_, index) => index + 1)
  );

  const bounds = [
    [
      [1, 2],
      [0, 8],
      [0, 0],
      [0, 0],
    ],
    [
      [1, 2],
      [0, 5],
      [1, 2],
      [0, 0],
    ],
    [
      [2, 2],
      [3, 6],
      [1, 2],
      [0, 0],
    ],
    [
      [2, 3],
      [5, 8],
      [2, 2],
      [3, 4],
    ],
    [
      [3, 3],
      [6, 10],
      [2, 3],
      [4, 6],
    ],
  ];
  const layouts = new Set();
  const chapterCosts = Array.from({ length: 5 }, () => []);
  const chapterCounts = Array.from({ length: 5 }, () => []);
  const handTunedNotes = new Set([1, 2, 3, 6, 7, 8, 15, 16, 17, 18, 30]);
  const costBands = [[10, 100], [20, 120], [95, 155], [130, 220], [140, 300]];
  const chapterNotes = [
    "Ohm's Law: long traces lose voltage.",
    'Boosters restore fading power rails.',
    'Split near loads to share one bus.',
    'A live fault traps the direct route; take the safe detour.',
    'Bridge crossings; share trunks to save copper.',
  ];
  for (const level of levels) {
    const chapter = Math.floor((level.id - 1) / 15);
    const slot = (level.id - 1) % 15;
    const size =
      chapter === 0
        ? slot < 5 ? 5 : slot < 14 ? 6 : 7
        : chapter === 1
          ? slot < 14 ? 6 : 7
          : chapter === 2
            ? slot < 5 ? 6 : 7
            : chapter === 3
              ? 7
              : slot < 5 ? 7 : 8;
    assert.equal(level.size, size, `sector ${level.id} board size`);
    assert.equal(level.mode, 'campaign');
    const counts = [
      level.targets.length,
      level.walls.length,
      level.boosters.length,
      level.hazards.length,
    ];
    if (handTunedNotes.has(level.id)) {
      assert.ok(level.labNote.length > 0 && !level.labNote.includes('\n'));
    } else {
      assert.equal(level.labNote, chapterNotes[chapter], `sector ${level.id} lab note`);
    }
    counts.forEach((count, i) => {
      const [minimum, maximum] = bounds[chapter][i];
      assert.ok(
        count >= minimum && count <= maximum,
        `sector ${level.id} count ${i}`
      );
    });
    const footprint = [
      level.source,
      ...level.targets.map(({ index }) => index),
      ...level.boosters,
      ...level.walls,
      ...level.hazards,
      ...(level.diodes ?? []).map(({ index }) => index),
    ];
    assert.equal(
      new Set(footprint).size,
      footprint.length,
      `sector ${level.id} overlapping cells`
    );
    const key = normalizedLayout(level);
    assert.ok(!layouts.has(key), `sector ${level.id} repeats a layout`);
    layouts.add(key);
    assert.ok(level.targetCost >= costBands[chapter][0] && level.targetCost <= costBands[chapter][1], `sector ${level.id} target cost band`);
    if (
      chapter === 0 &&
      ((level.id >= 4 && level.id <= 5) || (level.id >= 8 && level.id <= 14))
    ) {
      assert.ok(level.walls.length >= 1, `sector ${level.id} teaches keep-out routing`);
      assert.ok(
        level.targets.some(({ index }) => hasWallDetour(level, index)),
        `sector ${level.id} routes around a blocking wall`
      );
    }
    chapterCosts[chapter].push(level.targetCost);
    chapterCounts[chapter].push({
      receivers: level.targets.length,
      walls: level.walls.length,
      boosters: level.boosters.length,
      hazards: level.hazards.length,
    });
  }
  const sum = (costs) => costs.reduce((total, cost) => total + cost, 0);
  for (let i = 1; i < chapterCosts.length; i++) {
    assert.ok(sum(chapterCosts[i]) > sum(chapterCosts[i - 1]));
  }
  for (const counts of chapterCounts.slice(2)) {
    for (let index = 1; index < counts.length; index++) {
      assert.ok(counts[index].receivers >= counts[index - 1].receivers);
      assert.ok(counts[index].walls >= counts[index - 1].walls);
      assert.ok(counts[index].boosters >= counts[index - 1].boosters);
      assert.ok(counts[index].hazards >= counts[index - 1].hazards);
    }
  }

  assert.equal(DAILY_LEVEL_ID, 76);
  assert.equal(getLevelById(30)?.mode, 'campaign');
  assert.equal(getLevelById(31)?.mode, 'campaign');
  assert.equal(getLevelById(75)?.mode, 'campaign');
  assert.equal(getLevelById(DAILY_LEVEL_ID)?.mode, 'daily');

  for (const level of levels) {
    const cellCount = level.size * level.size;
    assert.ok(level.source >= 0 && level.source < cellCount);
    assert.ok(level.targets.length > 0);
    assert.ok(
      level.targets.every(
        (target) => target.index >= 0 && target.index < cellCount
      )
    );
    assert.ok(level.boosters.every((index) => index >= 0 && index < cellCount));
    assert.ok(level.walls.every((index) => index >= 0 && index < cellCount));
    assert.ok(level.hazards.every((index) => index >= 0 && index < cellCount));
    assert.ok(
      (level.diodes ?? []).every(
        ({ index, rotation }) =>
          index >= 0 && index < cellCount && rotation >= 0 && rotation <= 3
      )
    );
    assert.equal(
      (level.diodes ?? []).length,
      0,
      `sector ${level.id} diode count`
    );
    assert.deepEqual(
      level.requiredParts ?? [],
      level.id >= 61 ? [3, 4] : []
    );
  }
});

test('campaign chapters require distinct routing tactics', () => {
  const levels = getCampaignLevels();
  const distance = (a, b, size) => Math.abs(a % size - b % size) + Math.abs(Math.floor(a / size) - Math.floor(b / size));
  assert.equal(new Set(levels.map(({ title }) => title)).size, 75);
  for (const level of levels) {
    const { id, targets, targetCost, source, size } = level;
    if (id <= 3) {
      const expectedCosts = [10, 10, 30];
      const solution = solveCampaign(level, targetCost);
      assert.ok(solution);
      assert.equal(level.walls.length, 0);
      assert.equal(level.boosters.length, 0);
      assert.equal(level.hazards.length, 0);
      assert.equal(solution.cost, expectedCosts[id - 1]);
      assert.equal(
        solution.placements.filter(({ fixed, type }) => fixed === 'none' && type > 0).length,
        id === 3 ? 3 : 1
      );
    } else if (id >= 4 && id <= 5) {
      assert.equal(targets.length, 1);
      assert.ok(level.walls.length > 0);
      assert.ok(hasWallDetour(level, targets[0].index));
    } else if (id >= 6 && id <= 7) {
      assert.equal(targets.length, 2);
      assert.equal(level.walls.length, 0);
      assert.ok(targets.every(({ index }) => distance(index, source, size) === 2));
    } else if (id >= 8 && id <= 14) {
      assert.equal(targets.length, 2);
      assert.ok(level.walls.length > 0);
      assert.ok(targets.some(({ index }) => hasWallDetour(level, index)));
    } else if (id === 15) {
      assert.equal(size, 7);
      assert.match(level.title, /Spark's Spiral/);
      assert.ok(level.walls.length >= 5);
    } else if (id >= 16 && id <= 18) {
      assert.equal(targets.length, 1);
      assert.equal(level.boosters.length, 1);
      assert.equal(level.walls.length, 0);
      assert.equal(level.hazards.length, 0);
      assert.equal(solveCampaign({ ...level, boosters: [] }, Infinity), null);
      const solution = solveCampaign(level, targetCost);
      assert.ok(solution);
      assert.equal(
        solution.placements.some((placement) => placement.type === 3),
        false
      );
    } else if (id >= 19 && id <= 23) {
      assert.equal(targets.length, 1);
      assert.ok(level.walls.length > 0);
      assert.equal(level.hazards.length, 0);
      assert.equal(solveCampaign({ ...level, boosters: [] }, Infinity), null);
    } else if (id >= 24 && id <= 29) {
      assert.equal(targets.length, 2);
      assert.equal(level.hazards.length, 0);
      assert.equal(solveCampaign({ ...level, boosters: [] }, Infinity), null);
    } else if (id === 30) {
      assert.equal(size, 7);
      assert.equal(targets.length, 1);
      assert.match(level.title, /Spark's Relay Spiral/);
      assert.equal(level.hazards.length, 0);
      assert.equal(solveCampaign({ ...level, boosters: [] }, Infinity), null);
    } else if (id >= 31 && id <= 45) {
      const optimum = solveCampaign(level, targetCost);
      assert.ok(optimum?.placements.some((placement) => placement.fixed === 'none' && placement.type === 3), `sector ${id} must use a splitter`);
      const independentCost = targets.reduce((cost, { index }) => cost + (solveCampaign({ ...level, requiredParts: [] }, level.targetCost, [index])?.cost ?? -Infinity), 0);
      assert.ok(independentCost > targetCost, `sector ${id} rewards a shared bus`);
    } else if (id >= 46 && id <= 60) {
      assert.ok(hasHazardDetour(level), `sector ${id} must force a hazard detour`);
      if (id >= 49 && id <= 50) {
        const independentCost = targets.reduce((cost, { index }) => cost + (solveCampaign({ ...level, requiredParts: [] }, Infinity, [index])?.cost ?? -Infinity), 0);
        assert.ok(independentCost > targetCost, `sector ${id} must improve on the known independent-route failure`);
      }
    } else if (id >= 61) {
      const independentCost = targets.reduce((cost, { index }) => cost + (solveCampaign({ ...level, requiredParts: [] }, targetCost, [index])?.cost ?? -Infinity), 0);
      assert.ok(independentCost > targetCost, `sector ${id} must reward shared routes`);
      assert.ok(hasHazardDetour(level), `sector ${id} must force a hazard detour`);
      assert.deepEqual(level.requiredParts, [3, 4]);
      const optimum = solveCampaign(level, targetCost);
      assert.ok(optimum?.placements.some((placement) => placement.fixed === 'none' && placement.type === 3), `sector ${id} must use a splitter`);
      assert.ok(optimum?.placements.some((placement) => placement.fixed === 'none' && placement.type === 4), `sector ${id} must use a bridge`);
    }
  }
  for (const level of levels.filter(({ id }) => id >= 16 && id <= 30)) {
    const solution = solveCampaign(level, level.targetCost);
    assert.ok(solution, `sector ${level.id} remains solvable`);
    assert.equal(
      solution.placements.some((placement) => placement.type === 3),
      false,
      `sector ${level.id} must not use a splitter before Chapter III`
    );
  }
});

test('daily puzzle is identical for instants on the same UTC date', () => {
  const beforeMidnightInLosAngeles = getDailyLevel(
    new Date('2026-03-08T23:59:59-08:00')
  );
  const sameUtcDate = getDailyLevel(new Date('2026-03-09T20:00:00Z'));
  const nextUtcDate = getDailyLevel(new Date('2026-03-10T00:00:00Z'));

  assert.equal(beforeMidnightInLosAngeles.id, DAILY_LEVEL_ID);
  assert.equal(beforeMidnightInLosAngeles.date, '2026-03-09');
  assert.deepEqual(beforeMidnightInLosAngeles, sameUtcDate);
  assert.equal(nextUtcDate.date, '2026-03-10');
  assert.notDeepEqual(nextUtcDate, sameUtcDate);
  assert.equal(sameUtcDate.id, DAILY_LEVEL_ID);
  assert.ok(sameUtcDate.labNote.length > 0);
});
