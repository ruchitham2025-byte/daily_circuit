import { evaluate, type Placement, type Puzzle } from './rules.ts';
import { solve } from './solver.ts';

export type GeneratedLevel = Puzzle & {
  seed: number;
  difficulty: number;
  lesson: 'voltage-decay' | 'booster' | 'splitter' | 'hazard' | 'budget' | 'diode' | 'bridge' | 'advanced';
  placements: Placement[];
  targetCost: number;
};

type Random = () => number;

const MAX_ATTEMPTS = 8;
const MIN_SIZE = 3;
const MAX_SIZE = 12;

const seededRandom = (seed: number): Random => {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
};

const shuffled = <T,>(values: readonly T[], random: Random): T[] => {
  const result = [...values];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1));
    const current = result[index];
    const swap = result[swapIndex];
    if (current === undefined || swap === undefined) continue;
    result[index] = swap;
    result[swapIndex] = current;
  }
  return result;
};

const position = (size: number, row: number, column: number): number =>
  row * size + column;

const coordinate = (
  size: number,
  index: number
): { row: number; column: number } => ({
  row: Math.floor(index / size),
  column: index % size,
});

const adjacent = (size: number, index: number): number[] => {
  const { row, column } = coordinate(size, index);
  return [
    row > 0 ? position(size, row - 1, column) : -1,
    column + 1 < size ? position(size, row, column + 1) : -1,
    row + 1 < size ? position(size, row + 1, column) : -1,
    column > 0 ? position(size, row, column - 1) : -1,
  ].filter((nextIndex) => nextIndex >= 0);
};

const buildRoute = (
  size: number,
  source: number,
  target: number,
  blocked: ReadonlySet<number>,
  random: Random
): number[] | null => {
  const previous = new Map<number, number>();
  const visited = new Set<number>([source]);
  const queue = [source];

  while (queue.length > 0) {
    const current = queue.shift();
    if (current === undefined) break;
    if (current === target) break;

    for (const next of shuffled(adjacent(size, current), random)) {
      if (visited.has(next) || blocked.has(next)) continue;
      visited.add(next);
      previous.set(next, current);
      queue.push(next);
    }
  }

  if (!visited.has(target)) return null;

  const route = [target];
  let current = target;
  while (current !== source) {
    const parent = previous.get(current);
    if (parent === undefined) return null;
    route.push(parent);
    current = parent;
  }
  route.reverse();
  return route;
};

const createLessonLayout = (
  seed: number,
  size: number,
  difficulty: number,
  random: Random
): GeneratedLevel | null => {
  const center = Math.floor(size / 2);
  const source = position(size, center, center);
  const lesson =
    difficulty === 1 ? 'voltage-decay'
      : difficulty === 2 ? 'booster'
        : difficulty === 3 ? 'splitter'
          : difficulty === 4 ? 'hazard'
            : difficulty === 5 ? 'budget'
              : 'advanced';
  const needsSplitter = lesson === 'splitter' || lesson === 'budget';

  if (needsSplitter) {
    const split = position(size, center - 1, center);
    const branchLength = Math.min(center, size - 1 - center);
    const leftTarget = position(size, center - 1, center - branchLength);
    const rightTarget = position(size, center - 1, center + branchLength);
    const leftBranch = branchLength > 1
      ? [position(size, center - 1, center - 1), leftTarget]
      : [leftTarget];
    const rightBranch = branchLength > 1
      ? [position(size, center - 1, center + 1), rightTarget]
      : [rightTarget];
    const routes = [[source, split, ...leftBranch], [split, ...rightBranch]];
    const targets = [leftTarget, rightTarget];
    return createSplitLesson(
      seed,
      size,
      difficulty,
      lesson,
      routes,
      targets,
      source,
      split,
      random
    );
  }

  const target = lesson === 'booster'
    ? position(
      size,
      random() >= 0.5 ? size - 1 : 0,
      random() >= 0.5 ? size - 1 : 0
    )
    : random() >= 0.5
      ? position(size, center, random() >= 0.5 ? size - 1 : 0)
      : position(size, random() >= 0.5 ? size - 1 : 0, center);
  const idealRoute = buildRoute(size, source, target, new Set(), random);
  if (!idealRoute || idealRoute.length < 2) return null;

  const reserved = new Set(idealRoute);
  const blocked = new Set<number>();
  const hazards = new Set<number>();
  const obstacleCandidates = shuffled(
    Array.from({ length: size * size }, (_, index) => index)
      .filter((index) =>
        !reserved.has(index) &&
        adjacent(size, index).every((neighbor) => !reserved.has(neighbor))
      ),
    random
  );
  const wallCount = difficulty < 6 ? Math.min(1, Math.floor(size / 6)) :
    Math.min(2 + Math.floor((difficulty - 6) / 8), Math.floor(size));
  const hazardCount = lesson === 'hazard' ? 1 :
    difficulty >= 6 ? Math.min(1 + Math.floor((difficulty - 6) / 12), 3) : 0;
  let obstacleIndex = 0;

  for (let count = 0; count < wallCount; count += 1) {
    const cell = obstacleCandidates[obstacleIndex];
    if (cell === undefined) break;
    obstacleIndex += 1;
    blocked.add(cell);
  }
  for (let count = 0; count < hazardCount; count += 1) {
    const cell = obstacleCandidates[obstacleIndex];
    if (cell === undefined) break;
    obstacleIndex += 1;
    hazards.add(cell);
  }

  const blockedCells = new Set([...blocked, ...hazards]);
  const route = buildRoute(size, source, target, blockedCells, random);
  if (!route) return null;

  const puzzle: Puzzle = {
    size,
    source,
    targets: [],
    boosters: [],
    walls: [...blocked],
    hazards: [...hazards],
  };
  const placements = createPlacements(puzzle);
  const routeInteriors = route.slice(1, -1);
  if (lesson === 'booster' && routeInteriors.length > 0) {
    const boosterOffset = Math.min(routeInteriors.length - 1, Math.floor(routeInteriors.length / 2));
    const booster = routeInteriors[boosterOffset];
    if (booster !== undefined) puzzle.boosters = [booster];
  } else if (difficulty >= 6) {
    puzzle.boosters = routeInteriors.filter((_, offset) => offset % 4 === 3);
  }

  const reservedByCircuit = new Set<number>(route);
  if ([...hazards].some((hazard) =>
    adjacent(size, hazard).some((neighbor) => reservedByCircuit.has(neighbor))
  )) {
    return null;
  }

  for (const index of puzzle.walls) {
    const placement = placements[index];
    if (placement) placements[index] = { ...placement, fixed: 'wall' };
  }
  for (const index of puzzle.hazards) {
    const placement = placements[index];
    if (placement) placements[index] = { ...placement, fixed: 'hazard' };
  }
  for (const index of puzzle.boosters) {
    const placement = placements[index];
    if (placement) placements[index] = { ...placement, fixed: 'booster', type: 4 };
  }

  for (let pathIndex = 1; pathIndex < route.length - 1; pathIndex += 1) {
    const index = route[pathIndex];
    const previous = route[pathIndex - 1];
    const next = route[pathIndex + 1];
    if (index === undefined || previous === undefined || next === undefined) return null;
    if (puzzle.boosters.includes(index)) continue;

    const requiredDirections = [
      directionBetween(size, index, previous),
      directionBetween(size, index, next),
    ];
    const options = shuffled(
      componentOptions(puzzle, placements, index)
        .filter((option) => requiredDirections.every((direction) => option.connections.includes(direction))),
      random
    );
    const option = options[0];
    if (!option) return null;
    placements[index] = option.placement;
  }

  puzzle.targets = [{ index: target, voltage: 1 }];
  const targetPlacement = placements[target];
  if (targetPlacement) placements[target] = { ...targetPlacement, fixed: 'target', type: 4 };
  const initialEvaluation = evaluate(puzzle, placements);
  if (initialEvaluation.hazardPowered) return null;
  const targetVoltage = initialEvaluation.voltages.get(target) ?? 0;
  if (targetVoltage < 1) return null;
  puzzle.targets = [{ index: target, voltage: targetVoltage }];

  const solution = solve(puzzle);
  if (!solution) return null;
  const solvedEvaluation = evaluate(puzzle, solution);
  if (
    solvedEvaluation.hazardPowered ||
    solvedEvaluation.receivers.some((receiver) => !receiver.met)
  ) {
    return null;
  }

  return {
    ...puzzle,
    seed,
    difficulty,
    lesson,
    placements: solution,
    targetCost: solvedEvaluation.hardwareCost,
  };
};

const createPlacements = (puzzle: Puzzle): Placement[] =>
  Array.from({ length: puzzle.size * puzzle.size }, (_, index) => {
    if (index === puzzle.source) return { type: 4, rotation: 0, fixed: 'source' };
    if (puzzle.targets.some((target) => target.index === index)) {
      return { type: 4, rotation: 0, fixed: 'target' };
    }
    if (puzzle.boosters.includes(index)) {
      return { type: 4, rotation: 0, fixed: 'booster' };
    }
    const diode = puzzle.diodes?.find((candidate) => candidate.index === index);
    if (diode) {
      return { type: 5, rotation: diode.rotation, fixed: 'diode' };
    }
    if (puzzle.walls.includes(index)) return { type: 0, rotation: 0, fixed: 'wall' };
    if (puzzle.hazards.includes(index)) return { type: 4, rotation: 0, fixed: 'hazard' };
    return { type: 0, rotation: 0, fixed: 'none' };
  });

type ComponentOption = {
  placement: Placement;
  connections: readonly number[];
};

const componentOptions = (
  puzzle: Puzzle,
  placements: Placement[],
  index: number
): ComponentOption[] =>
  [1, 2, 3, 4].flatMap((type) =>
    Array.from({ length: 4 }, (_, rotation) => {
      const candidate = placements.slice();
      candidate[index] = { type, rotation, fixed: 'none' };
      return {
        placement: candidate[index] ?? { type, rotation, fixed: 'none' },
        connections: evaluate(puzzle, candidate).connections.get(index) ?? [],
      };
    })
  );

const directionBetween = (size: number, from: number, to: number): number => {
  const fromCoordinate = coordinate(size, from);
  const toCoordinate = coordinate(size, to);
  if (toCoordinate.row < fromCoordinate.row) return 0;
  if (toCoordinate.column > fromCoordinate.column) return 1;
  if (toCoordinate.row > fromCoordinate.row) return 2;
  return 3;
};

const createSplitLesson = (
  seed: number,
  size: number,
  difficulty: number,
  lesson: GeneratedLevel['lesson'],
  routes: number[][],
  targets: number[],
  source: number,
  forcedSplitter: number | null,
  random: Random
): GeneratedLevel | null => {
  const occupied = new Set(routes.flat());
  const wallCandidates = shuffled(
    Array.from({ length: size * size }, (_, index) => index)
      .filter((index) =>
        !occupied.has(index) &&
        adjacent(size, index).every((neighbor) => !occupied.has(neighbor))
      ),
    random
  );
  const wallCount = difficulty >= 5 ? Math.min(2, Math.floor(size / 3)) : 0;
  const walls = wallCandidates.slice(0, wallCount);
  const puzzle: Puzzle = {
    size,
    source,
    targets: [],
    boosters: [],
    walls,
    hazards: [],
  };
  const placements = createPlacements(puzzle);

  const neighbors = new Map<number, Set<number>>();
  for (const route of routes) {
    for (let offset = 1; offset < route.length; offset += 1) {
      const current = route[offset];
      const previous = route[offset - 1];
      if (current === undefined || previous === undefined) return null;
      const currentNeighbors = neighbors.get(current) ?? new Set<number>();
      const previousNeighbors = neighbors.get(previous) ?? new Set<number>();
      currentNeighbors.add(previous);
      previousNeighbors.add(current);
      neighbors.set(current, currentNeighbors);
      neighbors.set(previous, previousNeighbors);
    }
  }

  const targetSet = new Set(targets);
  for (const [index, adjacentCells] of neighbors) {
    if (index === source || targetSet.has(index)) continue;
    const requiredDirections = [...adjacentCells].map((neighbor) =>
      directionBetween(size, index, neighbor)
    );
    const options = shuffled(
      componentOptions(puzzle, placements, index)
        .filter((option) =>
          requiredDirections.every((direction) => option.connections.includes(direction))
        ),
      random
    );
    const selectedOption = index === forcedSplitter
      ? options.find((option) => option.placement.type === 3)
      : options[0];
    if (!selectedOption) return null;
    placements[index] = selectedOption.placement;
  }

  for (const wall of walls) {
    const placement = placements[wall];
    if (placement) placements[wall] = { ...placement, fixed: 'wall' };
  }
  puzzle.targets = targets.map((index) => ({ index, voltage: 1 }));
  for (const target of targets) {
    const placement = placements[target];
    if (placement) placements[target] = { ...placement, fixed: 'target', type: 4 };
  }

  const initialEvaluation = evaluate(puzzle, placements);
  if (initialEvaluation.hazardPowered) return null;
  const evaluatedTargets = targets.map((index) => ({
    index,
    voltage: initialEvaluation.voltages.get(index) ?? 0,
  }));
  if (evaluatedTargets.some((target) => target.voltage < 1)) return null;
  puzzle.targets = evaluatedTargets;

  const solution = solve(puzzle);
  if (!solution) return null;
  const solvedEvaluation = evaluate(puzzle, solution);
  if (
    solvedEvaluation.hazardPowered ||
    solvedEvaluation.receivers.some((receiver) => !receiver.met)
  ) {
    return null;
  }

  return {
    ...puzzle,
    seed,
    difficulty,
    lesson,
    placements: solution,
    targetCost: solvedEvaluation.hardwareCost,
  };
};

const createDailyLayout = (
  seed: number,
  size: number,
  difficulty: number,
  random: Random
): GeneratedLevel | null => {
  const center = Math.floor(size / 2);
  const source = position(size, center, center);

  const targetCount =
    difficulty >= 31 ? 3 : 2 + Math.floor(random() * 2);
  const targets: number[] = [];
  const targetPositions = new Set<number>([source]);
  let attempts = 0;
  while (targets.length < targetCount && attempts < 60) {
    attempts += 1;
    const row = Math.floor(random() * size);
    const col = Math.floor(random() * size);
    const idx = position(size, row, col);
    const minDist = Math.abs(row - center) + Math.abs(col - center);
    if (minDist >= 3 && !targetPositions.has(idx)) {
      targetPositions.add(idx);
      targets.push(idx);
    }
  }
  if (targets.length < 2) return null;

  const blocked = new Set<number>();
  const hazards = new Set<number>();
  const allReserved = new Set<number>([source, ...targets]);

  const obstacleCandidates = shuffled(
    Array.from({ length: size * size }, (_, index) => index)
      .filter((index) =>
        !allReserved.has(index) &&
        adjacent(size, index).every((neighbor) => !allReserved.has(neighbor))
      ),
    random
  );
  const wallCount = Math.min(2 + Math.floor(difficulty / 8), Math.floor(size / 2));
  const hazardCount = Math.min(1 + Math.floor(difficulty / 10), 3);
  let obstacleIndex = 0;
  for (let count = 0; count < wallCount; count += 1) {
    const cell = obstacleCandidates[obstacleIndex];
    if (cell === undefined) break;
    obstacleIndex += 1;
    blocked.add(cell);
    allReserved.add(cell);
  }
  for (let count = 0; count < hazardCount; count += 1) {
    const cell = obstacleCandidates[obstacleIndex];
    if (cell === undefined) break;
    obstacleIndex += 1;
    hazards.add(cell);
    allReserved.add(cell);
  }

  const routes: number[][] = [];
  const allRouteCells = new Set<number>([source]);
  for (const target of targets) {
    let route: number[] | null = null;
    for (let routeAttempt = 0; routeAttempt < 12; routeAttempt += 1) {
      const candidate = buildRoute(
        size,
        source,
        target,
        new Set([...blocked, ...hazards, ...allRouteCells]),
        random
      );
      if (!candidate || candidate.length < 4) continue;
      const hasStraightSegment = candidate.some((index, offset) => {
        if (offset === 0 || offset === candidate.length - 1) return false;
        const previous = candidate[offset - 1];
        const next = candidate[offset + 1];
        return (
          previous !== undefined &&
          next !== undefined &&
          directionBetween(size, index, previous) ===
            (directionBetween(size, index, next) + 2) % 4
        );
      });
      if (routes.length > 0 || hasStraightSegment) {
        route = candidate;
        break;
      }
    }
    if (!route) return null;
    for (const cell of route) allRouteCells.add(cell);
    routes.push(route);
  }

  if ([...hazards].some((hazard) =>
    adjacent(size, hazard).some((neighbor) => allRouteCells.has(neighbor))
  )) {
    return null;
  }

  const diodeRoute = routes[0];
  if (!diodeRoute) return null;
  const diodeIndex = diodeRoute.find((index, offset) => {
    if (offset === 0 || offset === diodeRoute.length - 1) return false;
    const previous = diodeRoute[offset - 1];
    const next = diodeRoute[offset + 1];
    return (
      previous !== undefined &&
      next !== undefined &&
      directionBetween(size, index, previous) ===
        (directionBetween(size, index, next) + 2) % 4
    );
  });
  if (diodeIndex === undefined) return null;
  const diodePrevious = diodeRoute[diodeRoute.indexOf(diodeIndex) - 1];
  if (diodePrevious === undefined) return null;
  const diode = {
    index: diodeIndex,
    rotation: directionBetween(size, diodeIndex, diodePrevious),
  };
  const puzzle: Puzzle = {
    size,
    source,
    targets: [],
    boosters: [],
    walls: [...blocked],
    hazards: [...hazards],
    diodes: [diode],
  };
  const placements = createPlacements(puzzle);

  const allRouteInteriors = new Set<number>();
  for (const route of routes) {
    for (const cell of route.slice(1, -1)) allRouteInteriors.add(cell);
  }
  const boosterCount = Math.min(1 + Math.floor(difficulty / 12), 3);
  const interiorArray = shuffled(
    [...allRouteInteriors].filter((index) => index !== diodeIndex),
    random
  );
  const boosters: number[] = [];
  for (let count = 0; count < Math.min(boosterCount, interiorArray.length); count += 1) {
    const cell = interiorArray[count];
    if (cell === undefined) break;
    boosters.push(cell);
  }
  puzzle.boosters = boosters;

  for (const index of puzzle.walls) {
    const placement = placements[index];
    if (placement) placements[index] = { ...placement, fixed: 'wall' };
  }
  for (const index of puzzle.hazards) {
    const placement = placements[index];
    if (placement) placements[index] = { ...placement, fixed: 'hazard' };
  }
  for (const index of puzzle.boosters) {
    const placement = placements[index];
    if (placement) placements[index] = { ...placement, fixed: 'booster', type: 4 };
  }

  const neighbors = new Map<number, Set<number>>();
  for (const route of routes) {
    for (let offset = 1; offset < route.length; offset += 1) {
      const current = route[offset];
      const previous = route[offset - 1];
      if (current === undefined || previous === undefined) return null;
      const currentNeighbors = neighbors.get(current) ?? new Set<number>();
      const previousNeighbors = neighbors.get(previous) ?? new Set<number>();
      currentNeighbors.add(previous);
      previousNeighbors.add(current);
      neighbors.set(current, currentNeighbors);
      neighbors.set(previous, previousNeighbors);
    }
  }

  const targetSet = new Set(targets);
  for (const [index, adjacentCells] of neighbors) {
    if (index === source || targetSet.has(index)) continue;
    if (puzzle.boosters.includes(index)) continue;
    if (puzzle.diodes?.some((diode) => diode.index === index)) continue;

    const requiredDirections = [...adjacentCells].map((neighbor) =>
      directionBetween(size, index, neighbor)
    );
    const options = shuffled(
      componentOptions(puzzle, placements, index)
        .filter((option) =>
          requiredDirections.every((direction) => option.connections.includes(direction))
        ),
      random
    );
    const option = options[0];
    if (!option) return null;
    placements[index] = option.placement;
  }

  puzzle.targets = targets.map((index) => ({ index, voltage: 1 }));
  for (const target of targets) {
    const placement = placements[target];
    if (placement) placements[target] = { ...placement, fixed: 'target', type: 4 };
  }

  const initialEvaluation = evaluate(puzzle, placements);
  if (initialEvaluation.hazardPowered) return null;
  const evaluatedTargets = targets.map((index) => ({
    index,
    voltage: initialEvaluation.voltages.get(index) ?? 0,
  }));
  if (evaluatedTargets.some((target) => target.voltage < 1)) return null;
  puzzle.targets = evaluatedTargets;

  const solution = solve(puzzle);
  if (!solution) return null;
  const solvedEvaluation = evaluate(puzzle, solution);
  if (
    solvedEvaluation.hazardPowered ||
    solvedEvaluation.receivers.some((receiver) => !receiver.met)
  ) {
    return null;
  }

  const solutionParts = solution.filter(
    (placement) => placement.fixed === 'none' && placement.type > 0
  ).length;
  const minimumParts =
    difficulty < 11 ? 4 : difficulty < 21 ? 6 : difficulty < 31 ? 7 : 9;
  const minimumCost =
    difficulty < 11 ? 45 : difficulty < 21 ? 75 : difficulty < 31 ? 90 : difficulty < 41 ? 120 : 150;
  if (
    solutionParts < minimumParts ||
    solvedEvaluation.hardwareCost < minimumCost ||
    solvedEvaluation.receivers.length < (difficulty >= 31 ? 3 : 2)
  ) {
    return null;
  }

  return {
    ...puzzle,
    seed,
    difficulty,
    lesson: 'diode',
    placements: solution,
    targetCost: solvedEvaluation.hardwareCost,
  };
};

export const generate = (
  seed: number,
  size: number,
  difficulty: number
): GeneratedLevel | null => {
  if (!Number.isInteger(seed)) throw new Error('Seed must be an integer.');
  if (!Number.isInteger(size) || size < MIN_SIZE || size > MAX_SIZE) {
    throw new Error(`Size must be an integer from ${MIN_SIZE} to ${MAX_SIZE}.`);
  }
  if (!Number.isInteger(difficulty) || difficulty < 1 || difficulty > 50) {
    throw new Error('Difficulty must be an integer from 1 to 50.');
  }

  const dailyAttempts = MAX_ATTEMPTS * 3;
  const maxAttempts = difficulty >= 6 ? dailyAttempts : MAX_ATTEMPTS;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const random = seededRandom(seed + attempt * 0x9e3779b9);
    const level = difficulty >= 6
      ? createDailyLayout(seed, size, difficulty, random)
      : createLessonLayout(seed, size, difficulty, random);
    if (level) return level;
  }

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    const random = seededRandom(seed + attempt * 0x9e3779b9 + 0x12345);
    const level =
      difficulty >= 6
        ? createDailyLayout(seed, size, difficulty, random)
        : createLessonLayout(seed, size, difficulty, random);
    if (level) return level;
  }
  return null;
};
