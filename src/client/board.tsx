import { useRef } from 'react';
import type { CSSProperties } from 'react';
import type { Placement, PuzzleEvaluation } from './rules';
import type { DailyLevel } from './puzzles';
import { Part, Device } from './parts';
import { names } from './rules';
export function Board({
  level,
  grid,
  result,
  onCell,
}: {
  level: DailyLevel;
  grid: Placement[];
  result: PuzzleEvaluation;
  onCell: (i: number) => void;
}) {
  const activePointer = useRef<{ id: number; lastCell: number } | null>(null);

  const cellFromPoint = (container: HTMLElement, clientX: number, clientY: number) => {
    const rect = container.getBoundingClientRect();
    const col = Math.floor(((clientX - rect.left) / rect.width) * level.size);
    const row = Math.floor(((clientY - rect.top) / rect.height) * level.size);
    if (col < 0 || row < 0 || col >= level.size || row >= level.size) return -1;
    const index = row * level.size + col;
    return index >= 0 && index < grid.length ? index : -1;
  };

  return (
    <div className="chassis">
      <div className="machine-label">
        <i />
        <span>DC-06 POWER ROUTING UNIT</span>
        <i />
      </div>
      <div
        className={`sockets ${result.hazardPowered ? 'overloaded' : ''}`}
        style={{
          gridTemplateColumns: `repeat(${level.size},minmax(0,1fr))`,
          gridTemplateRows: `repeat(${level.size},minmax(0,1fr))`,
          '--gap': `${Math.max(2, Math.round(9 - level.size * 0.7))}px`,
          '--vfont': `${Math.max(6, Math.min(11, Math.round(34 / level.size)))}px`,
        } as CSSProperties}
        onPointerDown={(event) => {
          if (!event.isPrimary || event.button !== 0) return;
          const target = event.target instanceof HTMLElement ? event.target : null;
          const cell = target?.closest<HTMLElement>('[data-cell]');
          if (!cell) return;
          event.preventDefault();
          event.currentTarget.setPointerCapture(event.pointerId);
          const index = Number(cell.dataset['cell']);
          activePointer.current = { id: event.pointerId, lastCell: index };
          onCell(index);
        }}
        onPointerMove={(event) => {
          const pointer = activePointer.current;
          if (!pointer || pointer.id !== event.pointerId) return;
          const index = cellFromPoint(event.currentTarget, event.clientX, event.clientY);
          if (index < 0 || index === pointer.lastCell) return;
          pointer.lastCell = index;
          onCell(index);
        }}
        onPointerUp={(event) => {
          if (activePointer.current?.id === event.pointerId) {
            activePointer.current = null;
          }
          if (event.currentTarget.hasPointerCapture(event.pointerId)) {
            event.currentTarget.releasePointerCapture(event.pointerId);
          }
        }}
        onPointerCancel={() => {
          activePointer.current = null;
        }}
      >
        {grid.map((p, i) => {
          const live = (result.voltages.get(i) ?? 0) > 0;
          const receiver = result.receivers.find((r) => r.index === i);
          return (
            <button
              key={i}
              data-cell={i}
              onClick={(event) => {
                if (event.detail === 0) onCell(i);
              }}
              className={`socket ${p.fixed} ${p.type && p.fixed === 'none' ? 'fitted' : ''} ${live ? 'energized' : ''} ${receiver?.met ? 'receiver-charged' : ''}`}
              aria-label={`${String.fromCharCode(65 + Math.floor(i / level.size))}${1 + (i % level.size)}: ${p.fixed === 'none' ? (p.type ? names[p.type] ?? 'part' : 'empty socket') : p.fixed}${receiver ? ` needs ${receiver.requiredVoltage} volts` : ''}`}
            >
              {p.fixed === 'none' ? (
                p.type ? (
                  <Part
                    type={p.type}
                    rotation={
                      p.rotation + (p.type === 1 ? 1 : p.type === 3 ? 1 : 0)
                    }
                    live={live}
                  />
                ) : (
                  <span className="pins" />
                )
              ) : p.fixed === 'wall' ? (
                <span className="vent" />
              ) : (
                <span className="module">
                  <Device kind={p.fixed} />
                  <small>
                    {p.fixed === 'source'
                      ? '5V'
                      : p.fixed === 'target'
                        ? `${receiver?.requiredVoltage ?? 0}V`
                        : p.fixed === 'booster'
                          ? '+5V'
                          : '!'}
                  </small>
                </span>
              )}
            </button>
          );
        })}
      </div>
      <div className="machine-bottom">
        <i />
        <span className="slots" />
        <span className="serial">DC / LAB SERIES</span>
        <i />
      </div>
    </div>
  );
}
