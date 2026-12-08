export type FixedType = 'none' | 'source' | 'target' | 'wall' | 'booster' | 'hazard' | 'diode';

export type Diode = {
  index: number;
  rotation: number;
};

export type Placement = {
  type: number;
  rotation: number;
  fixed: FixedType;
};

export type Puzzle = {
  size: number;
  source: number;
  targets: readonly { index: number; voltage: number }[];
  boosters: readonly number[];
  walls: readonly number[];
  hazards: readonly number[];
  diodes?: readonly Diode[];
  requiredParts?: readonly number[];
};

export type ReceiverResult = {
  index: number;
  voltage: number;
  requiredVoltage: number;
  met: boolean;
};

export type PuzzleEvaluation = {
  voltages: ReadonlyMap<number, number>;
  receivers: ReceiverResult[];
  hazardPowered: boolean;
  hardwareCost: number;
  totalCost: number;
  connections: ReadonlyMap<number, readonly number[]>;
  energizedConnections: ReadonlyMap<number, readonly number[]>;
  requiredPartsMet: boolean;
};

export const campaignBudget = (sector: number, par: number) =>
  par + (sector <= 15 ? 15 : sector <= 30 ? 10 : sector <= 45 ? 5 : 0);

export const clearanceFor = (result: PuzzleEvaluation, hardwareLimit = Infinity) => {
  if (result.hazardPowered) return 'overload';
  if (
    !result.receivers.length ||
    result.receivers.some((receiver) => !receiver.met) ||
    !result.requiredPartsMet
  ) return 'routing';
  return result.hardwareCost > hardwareLimit ? 'over-budget' : 'clear';
};

type Direction = {
  row: number;
  column: number;
  direction: number;
  opposite: number;
};

export const DIRECTIONS: readonly Direction[] = [
  { row: -1, column: 0, direction: 0, opposite: 2 },
  { row: 0, column: 1, direction: 1, opposite: 3 },
  { row: 1, column: 0, direction: 2, opposite: 0 },
  { row: 0, column: -1, direction: 3, opposite: 1 },
];

export const names = ['Eraser', 'Conduit', 'Corner', 'Splitter', 'Bridge'];
export const SOURCE_VOLTAGE = 5;
export const BOOSTER_VOLTAGE = 5;
const COMPONENT_COSTS: Record<number, number> = {
  1: 10,
  2: 15,
  3: 25,
  4: 30,
};
const COMPONENT_ARMS: Record<number, readonly number[]> = {
  0: [],
  1: [0, 2],
  2: [0, 1],
  3: [0, 1, 2],
  4: [0, 1, 2, 3],
};
const ALL_ARMS = [0, 1, 2, 3];
const oppositeDirection = (direction: number): number => (direction + 2) % 4;

const armsFor = (placement: Placement | undefined): number[] => {
  if (!placement || placement.fixed === 'wall') return [];
  if (placement.fixed === 'diode') {
    return [
      placement.rotation,
      oppositeDirection(placement.rotation),
    ];
  }
  if (placement.fixed !== 'none') return ALL_ARMS;
  const arms = COMPONENT_ARMS[placement.type] ?? [];
  return arms.map((arm) => (arm + placement.rotation) % 4);
};

const fixedTypeAt = (puzzle: Puzzle, index: number): FixedType => {
  if (index === puzzle.source) return 'source';
  if (puzzle.targets.some((target) => target.index === index)) return 'target';
  if (puzzle.boosters.includes(index)) return 'booster';
  if (puzzle.walls.includes(index)) return 'wall';
  if (puzzle.hazards.includes(index)) return 'hazard';
  if (puzzle.diodes?.some((diode) => diode.index === index)) return 'diode';
  return 'none';
};

export const evaluate = (
  puzzle: Puzzle,
  placements: readonly Placement[],
  additionalCost = 0
): PuzzleEvaluation => {
  const cellCount = puzzle.size * puzzle.size;
  const connections = new Map<number, readonly number[]>();
  const effectivePlacements: (Placement | undefined)[] = [];
  let hardwareCost = 0;

  for (let index = 0; index < cellCount; index += 1) {
    const placement = placements[index];
    if (!placement) {
      effectivePlacements.push(undefined);
      connections.set(index, []);
      continue;
    }
    const effectivePlacement = { ...placement, fixed: fixedTypeAt(puzzle, index) };
    effectivePlacements.push(effectivePlacement);
    connections.set(index, armsFor(effectivePlacement));
    if (effectivePlacement.fixed === 'none' && effectivePlacement.type > 0) {
      hardwareCost += COMPONENT_COSTS[effectivePlacement.type] ?? 10;
    }
  }

  const voltages = new Map<number, number>([[puzzle.source, SOURCE_VOLTAGE]]);
  const initialState = `${puzzle.source}:source`;
  const stateVoltages = new Map<string, number>([[initialState, SOURCE_VOLTAGE]]);
  const queue: { index: number; voltage: number; entryPort: number | null }[] = [
    { index: puzzle.source, voltage: SOURCE_VOLTAGE, entryPort: null },
  ];
  const energized = new Map<number, Set<number>>();
  const markEnergized = (index: number, direction: number): void => {
    const directions = energized.get(index) ?? new Set<number>();
    directions.add(direction);
    energized.set(index, directions);
  };
  let hazardPowered = false;

  while (queue.length > 0) {
    queue.sort((left, right) => right.voltage - left.voltage);
    const current = queue.shift();
    if (!current || current.voltage <= 0) continue;

    const row = Math.floor(current.index / puzzle.size);
    const column = current.index % puzzle.size;
    const currentConnections = connections.get(current.index) ?? [];
    const currentPlacement = effectivePlacements[current.index];
    if (!currentPlacement) continue;

    for (const direction of DIRECTIONS) {
      if (!currentConnections.includes(direction.direction)) continue;
      if (
        currentPlacement.fixed === 'diode' &&
        (current.entryPort !== currentPlacement.rotation ||
          direction.direction !== oppositeDirection(currentPlacement.rotation))
      ) {
        continue;
      }
      if (
        currentPlacement.fixed === 'none' &&
        currentPlacement.type === 4 &&
        current.entryPort !== null &&
        direction.direction !== oppositeDirection(current.entryPort)
      ) {
        continue;
      }
      const nextRow = row + direction.row;
      const nextColumn = column + direction.column;
      if (
        nextRow < 0 ||
        nextRow >= puzzle.size ||
        nextColumn < 0 ||
        nextColumn >= puzzle.size
      ) {
        continue;
      }

      const nextIndex = nextRow * puzzle.size + nextColumn;
      const nextPlacement = effectivePlacements[nextIndex];
      const nextConnections = connections.get(nextIndex) ?? [];
      if (!nextPlacement || !nextConnections.includes(direction.opposite)) continue;
      if (
        nextPlacement.fixed === 'diode' &&
        direction.opposite !== nextPlacement.rotation
      ) {
        continue;
      }
      if (nextPlacement.fixed === 'hazard') hazardPowered = true;

      const nextVoltage =
        nextPlacement.fixed === 'booster'
          ? BOOSTER_VOLTAGE
          : current.voltage - 1;
      if (nextVoltage < 0) continue;
      markEnergized(current.index, direction.direction);
      markEnergized(nextIndex, direction.opposite);
      if (nextVoltage > (voltages.get(nextIndex) ?? -1)) {
        voltages.set(nextIndex, nextVoltage);
      }
      const stateKey =
        nextPlacement.fixed === 'none' && nextPlacement.type === 4
          ? `${nextIndex}:${direction.opposite}`
          : nextPlacement.fixed === 'diode'
            ? `${nextIndex}:${direction.opposite}`
            : `${nextIndex}:any`;
      if (nextVoltage > (stateVoltages.get(stateKey) ?? -1)) {
        stateVoltages.set(stateKey, nextVoltage);
        queue.push({
          index: nextIndex,
          voltage: nextVoltage,
          entryPort: direction.opposite,
        });
      }
    }
  }

  const receivers = puzzle.targets.map((target) => {
    const voltage = voltages.get(target.index) ?? 0;
    return {
      index: target.index,
      voltage,
      requiredVoltage: target.voltage,
      met: voltage >= target.voltage,
    };
  });
  const requiredPartsMet = (puzzle.requiredParts ?? []).every((type) =>
    effectivePlacements.some((placement, index) => {
      if (placement?.fixed !== 'none' || placement.type !== type) return false;
      if (type !== 4) return true;
      const activeArms = energized.get(index);
      return ALL_ARMS.every((direction) => activeArms?.has(direction));
    })
  );

  return {
    voltages,
    receivers,
    hazardPowered,
    hardwareCost,
    totalCost: hardwareCost + additionalCost,
    connections,
    energizedConnections: new Map(
      [...energized].map(([index, directions]) => [index, [...directions]])
    ),
    requiredPartsMet,
  };
};
