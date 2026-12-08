import type { Placement, Puzzle, PuzzleEvaluation } from './rules';

type PathNode = {
  index: number;
  entryPort: number | null;
  distance: number;
  previous: string | null;
};

const directions = [
  { row: -1, column: 0, direction: 0, opposite: 2 },
  { row: 0, column: 1, direction: 1, opposite: 3 },
  { row: 1, column: 0, direction: 2, opposite: 0 },
  { row: 0, column: -1, direction: 3, opposite: 1 },
] as const;

export function currentPathSteps(
  puzzle: Pick<Puzzle, 'size' | 'source' | 'targets'>,
  grid: readonly Placement[],
  result: PuzzleEvaluation
): Map<number, number> {
  const startKey = `${puzzle.source}:source`;
  const nodes = new Map<string, PathNode>([
    [
      startKey,
      {
        index: puzzle.source,
        entryPort: null,
        distance: 0,
        previous: null,
      },
    ],
  ]);
  const queue = [startKey];

  for (let cursor = 0; cursor < queue.length; cursor += 1) {
    const currentKey = queue[cursor];
    if (!currentKey) continue;
    const current = nodes.get(currentKey);
    if (!current) continue;
    const currentPlacement = grid[current.index];
    if (!currentPlacement) continue;
    const currentArms =
      result.energizedConnections.get(current.index) ?? [];
    const row = Math.floor(current.index / puzzle.size);
    const column = current.index % puzzle.size;

    for (const direction of directions) {
      if (!currentArms.includes(direction.direction)) continue;
      if (
        currentPlacement.fixed === 'none' &&
        currentPlacement.type === 4 &&
        current.entryPort !== null &&
        direction.direction !== (current.entryPort + 2) % 4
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
      const nextArms = result.energizedConnections.get(nextIndex) ?? [];
      if (!nextArms.includes(direction.opposite)) continue;
      const nextKey = `${nextIndex}:${direction.opposite}`;
      if (nodes.has(nextKey)) continue;
      nodes.set(nextKey, {
        index: nextIndex,
        entryPort: direction.opposite,
        distance: current.distance + 1,
        previous: currentKey,
      });
      queue.push(nextKey);
    }
  }

  const arrivalSteps = new Map<number, number>();
  for (const target of puzzle.targets) {
    let targetKey: string | undefined;
    for (const stateKey of queue) {
      if (nodes.get(stateKey)?.index === target.index) {
        targetKey = stateKey;
        break;
      }
    }
    if (!targetKey) continue;

    let stateKey: string | null = targetKey;
    while (stateKey) {
      const node = nodes.get(stateKey);
      if (!node) break;
      const currentDistance = arrivalSteps.get(node.index);
      if (currentDistance === undefined || node.distance < currentDistance) {
        arrivalSteps.set(node.index, node.distance);
      }
      stateKey = node.previous;
    }
  }

  return arrivalSteps;
}
