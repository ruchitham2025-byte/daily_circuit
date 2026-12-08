import type { Placement, PuzzleEvaluation } from './rules';
import type { DailyLevel } from './puzzles.client';
import { Part, Device } from './parts';
import { names } from './rules';
export function Board({
  level,
  grid,
  result,
  onCell,
  onErase,
  firstTapIndex,
  winningPath,
  winDurationMs,
  tileFeedback,
  onFeedbackComplete,
}: {
  level: DailyLevel;
  grid: Placement[];
  result: PuzzleEvaluation;
  onCell: (i: number) => void;
  onErase: (i: number) => void;
  firstTapIndex?: number | undefined;
  winningPath?: ReadonlyMap<number, number> | undefined;
  winDurationMs?: number | undefined;
  tileFeedback?:
    | {
        index: number;
        kind: 'place' | 'rotate' | 'erase' | 'invalid';
        token: number;
      }
    | null
    | undefined;
  onFeedbackComplete?: ((token: number) => void) | undefined;
}) {
  const maxPathSteps = winningPath
    ? Array.from(winningPath.values()).reduce(
        (maximum, steps) => Math.max(maximum, steps),
        0
      )
    : 0;
  const travelWindow = Math.max(0, (winDurationMs ?? 0) - 280);
  const bootWindow = 120;
  return (
    <div className="chassis">
      <div className="machine-label">
        <i />
        <span>DC-{String(level.size).padStart(2, '0')} POWER ROUTING UNIT</span>
        <i />
      </div>
      <div
        className={`sockets grid-${level.size} ${result.hazardPowered ? 'overloaded' : ''}`}
      >
        {grid.map((p, i) => {
          const voltage = result.voltages.get(i) ?? 0;
          const live = voltage > 0;
          const liveArms = result.energizedConnections.get(i) ?? [];
          const receiver = result.receivers.find((r) => r.index === i);
          const pathSteps = winningPath?.get(i);
          const inWinningPath = pathSteps !== undefined;
          const animationDelay =
            pathSteps === undefined
              ? undefined
              : `${Math.round(
                  (pathSteps / Math.max(1, maxPathSteps)) * travelWindow
                )}ms`;
          const bootDelay = `${Math.round(
            (i / Math.max(1, grid.length - 1)) * bootWindow
          )}ms`;
          const feedbackKind =
            tileFeedback?.index === i ? tileFeedback.kind : undefined;
          const feedbackVariant =
            tileFeedback?.index === i
              ? tileFeedback.token % 2 === 0
                ? 'a'
                : 'b'
              : '';
          const row = Math.floor(i / level.size);
          const column = i % level.size;
          return (
            <button
              key={i}
              data-cell={i}
              type="button"
              data-rotation={p.type && p.fixed === 'none' ? p.rotation : undefined}
              onClick={() => onCell(i)}
              onContextMenu={p.fixed === 'none' ? (event) => {
                event.preventDefault();
                onErase(i);
              } : undefined}
              className={`socket ${p.fixed} ${p.type && p.fixed === 'none' ? 'fitted' : ''} ${live ? 'energized' : ''} ${receiver?.met ? 'receiver-charged' : ''} ${inWinningPath ? 'current-travel' : ''} ${inWinningPath && p.fixed === 'target' ? 'current-target' : ''} ${firstTapIndex === i ? 'first-tap-highlight' : ''} ${feedbackKind ? `feedback-${feedbackKind}-${feedbackVariant}` : ''}`}
              style={
                animationDelay === undefined ? undefined : { animationDelay }
              }
              onAnimationEnd={(event) => {
                if (
                  event.animationName.startsWith('tile-') &&
                  tileFeedback?.index === i
                ) {
                  onFeedbackComplete?.(tileFeedback.token);
                }
              }}
              aria-label={`Row ${row + 1}, column ${column + 1}, ${
                p.fixed === 'none'
                  ? p.type
                    ? `${(names[p.type] ?? 'part').toLowerCase()}${p.type === 2 ? ' conduit' : ''}`
                    : 'empty socket'
                  : p.fixed === 'source'
                    ? '5 volt core'
                    : p.fixed === 'target'
                      ? 'receiver'
                      : p.fixed === 'booster'
                        ? '5 volt booster'
                        : p.fixed === 'hazard'
                          ? 'hazard'
                          : p.fixed === 'wall'
                            ? 'blocked wall'
                            : 'one-way diode'
              }${
                receiver
                  ? `, ${receiver.voltage} volts, requires ${receiver.requiredVoltage} volts`
                  : live
                    ? `, ${voltage} volts`
                    : ''
              }${firstTapIndex === i ? ', first route tile to place' : ''}`}
            >
              <span className="socket-inner" style={{ animationDelay: bootDelay }}>
                {p.fixed === 'none' ? (
                  p.type ? (
                    <Part
                      type={p.type}
                      rotation={p.rotation}
                      live={live}
                      liveArms={liveArms}
                    />
                  ) : (
                    <span className="pins" />
                  )
                ) : p.fixed === 'wall' ? (
                  <span className="vent" />
                ) : (
                  <span className="module">
                    <Device kind={p.fixed} rotation={p.rotation} />
                    <small>
                      {p.fixed === 'source'
                        ? '5V'
                        : p.fixed === 'target'
                          ? receiver && receiver.voltage > 0
                            ? `${receiver.voltage}/${receiver.requiredVoltage}V`
                            : `${receiver?.requiredVoltage ?? 0}V`
                          : p.fixed === 'booster'
                            ? '+5V'
                            : p.fixed === 'diode'
                              ? `${live ? `${voltage}V ` : ''}${['↓', '←', '↑', '→'][(p.rotation + 2) % 4]}`
                              : '!'}
                    </small>
                  </span>
                )}
                {p.fixed === 'none' && p.type > 0 && live && (
                  <small key={voltage} className="wire-voltage">
                    {voltage}V
                  </small>
                )}
              </span>
            </button>
          );
        })}
      </div>
      <div className="machine-bottom" aria-hidden="true">
        <i />
        <span className="slots" />
        <span className="serial">DC / LAB SERIES</span>
        <i />
      </div>
    </div>
  );
}
