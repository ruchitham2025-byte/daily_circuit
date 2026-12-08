import { DIRECTIONS, evaluate, type Placement, type Puzzle } from './rules.ts';

const options = [
  ...[0b0101, 0b0011, 0b0111].flatMap((base, part) =>
    Array.from({ length: 4 }, (_, rotation) => ({
      mask: ((base << rotation) | (base >> (4 - rotation))) & 15,
      type: part + 1,
      rotation,
      cost: [10, 15, 25][part] ?? 0,
    }))
  ),
  { mask: 15, type: 4, rotation: 0, cost: 30 },
];
const parts = Array.from({ length: 16 }, (_, mask) =>
  options.find((part) => part.mask === mask)
);
type Route = { masks: Uint8Array; cost: number };

export function solveCampaign(
  puzzle: Puzzle,
  maximumCost = Infinity,
  requiredReceivers: readonly number[] = puzzle.targets.map(({ index }) => index)
): { placements: Placement[]; cost: number } | null {
  const { size, source, targets, boosters, walls, hazards } = puzzle;
  const requested = targets.filter(({ index }) => requiredReceivers.includes(index));
  const count = size ** 2;
  const fixed = new Set([
    source,
    ...targets.map(({ index }) => index),
    ...boosters,
    ...(puzzle.diodes ?? []).map(({ index }) => index),
  ]);
  const diodes = new Map((puzzle.diodes ?? []).map((diode) => [diode.index, diode]));
  const blocked = new Set([...walls, ...hazards]);
  const boost = new Set(boosters);
  const adjacency = Array.from({ length: count }, (_, i) =>
    DIRECTIONS.flatMap((d) => {
      const row = Math.floor(i / size) + d.row;
      const column = (i % size) + d.column;
      if (row < 0 || column < 0 || row >= size || column >= size) return [];
      return [
        {
          next: row * size + column,
          out: 1 << d.direction,
          back: 1 << d.opposite,
        },
      ];
    })
  );
  // A directly connected hazard always overloads when the adjacent hub is live.
  for (const index of fixed) {
    if (adjacency[index]?.some(({ next }) => hazards.includes(next)))
      blocked.add(index);
  }
  if (blocked.has(source) || requested.some(({ index }) => blocked.has(index)))
    return null;
  const neighbors = adjacency.map((edges) =>
    edges.filter(({ next }) => !blocked.has(next))
  );
  const distance = (a: number, b: number) =>
    Math.abs((a % size) - (b % size)) +
    Math.abs(Math.floor(a / size) - Math.floor(b / size));
  const hubBits = boosters.map((hub) => ({ hub, bit: 1n << BigInt(hub) }));
  const routes = requested
    .map(({ index, voltage }) => {
      const unique = new Map<string, Route>();
      const masks = new Uint8Array(count);
      // Any powered receiver has a source-to-receiver walk. Between voltage resets,
      // repeating cells only loses voltage; a booster never needs to reset twice.
      function walk(
        cell: number,
        power: number,
        hubs: bigint,
        leg: bigint,
        incomingDirection: number | null
      ) {
        if (cell === index && power >= voltage) {
          let cost = 0;
          for (const mask of masks) {
            if (!mask) continue;
            const part = parts[mask];
            if (!part) return;
            cost += part.cost;
          }
          if (cost <= maximumCost)
            unique.set(masks.join(','), { masks: masks.slice(), cost });
          return;
        }
        if (
          power <= 0 ||
          (distance(cell, index) > power - voltage &&
            !hubBits.some(
              ({ hub, bit }) =>
                (hubs & bit) === 0n && distance(cell, hub) <= power
            ))
        )
          return;
        for (const { next, out, back } of neighbors[cell] ?? []) {
          const currentDiode = diodes.get(cell);
          const nextDiode = diodes.get(next);
          const outgoingDirection = Math.log2(out);
          if (
            (currentDiode &&
              incomingDirection !== null &&
              outgoingDirection !== (currentDiode.rotation + 2) % 4) ||
            (nextDiode && back !== nextDiode.rotation)
          ) {
            continue;
          }
          const bit = 1n << BigInt(next);
          const reset = boost.has(next);
          if (
            next === source ||
            (reset ? (hubs & bit) !== 0n : (leg & bit) !== 0n)
          )
            continue;
          if (power === 1 && !reset) continue;
          const from = masks[cell] ?? 0;
          const to = masks[next] ?? 0;
          if (!fixed.has(cell)) masks[cell] = from | out;
          if (!fixed.has(next)) masks[next] = to | back;
          if (masks[cell] !== 15 && masks[next] !== 15) {
            walk(
              next,
              reset ? 5 : power - 1,
              reset ? hubs | bit : hubs,
              reset ? bit : leg | bit,
              back
            );
          }
          masks[cell] = from;
          masks[next] = to;
        }
      }
      walk(source, 5, 0n, 1n << BigInt(source), null);
      return [...unique.values()].sort((a, b) => a.cost - b.cost);
    })
    .sort((a, b) => a.length - b.length);

  let best: { placements: Placement[]; cost: number } | null = null;
  // Union one witness per receiver. Extra arms only add connectivity and cannot
  // make an unsafe union safe, so testing the cheapest part per mask suffices.
  function combine(depth: number, masks: Uint8Array, cost: number) {
    if (best && cost >= best.cost) return;
    const candidates = routes[depth];
    if (!candidates) {
      const placements = Array.from(masks, (mask) => mask).map(
        (mask, index): Placement => {
          const diode = diodes.get(index);
          if (diode) {
            return {
              type: 5,
              rotation: diode.rotation,
              fixed: 'diode',
            };
          }
          const part = parts[mask];
          return {
            type: part?.type ?? 0,
            rotation: part?.rotation ?? 0,
            fixed: 'none',
          };
        }
      );
      const result = evaluate(puzzle, placements);
      if (
        !result.hazardPowered &&
        result.requiredPartsMet &&
        result.receivers.every(({ index, met }) => !requiredReceivers.includes(index) || met)
      ) {
        best = { placements, cost };
      }
      return;
    }
    for (const route of candidates) {
      if (best && route.cost >= best.cost) break;
      const merged = masks.slice();
      let total = cost;
      let valid = true;
      for (let i = 0; i < count; i++) {
        const previous = masks[i] ?? 0;
        const mask = previous | (route.masks[i] ?? 0);
        if (mask === previous) continue;
        const part = parts[mask];
        if (!part) {
          valid = false;
          break;
        }
        total += part.cost - (parts[previous]?.cost ?? 0);
        if (total > maximumCost || (best && total >= best.cost)) {
          valid = false;
          break;
        }
        merged[i] = mask;
      }
      if (valid) combine(depth + 1, merged, total);
    }
  }
  combine(0, new Uint8Array(count), 0);
  return best;
}
