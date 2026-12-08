import { Eraser, Skull, ChevronsUp, RadioReceiver, Zap, ArrowDown } from 'lucide-react';

export function Part({
  type,
  rotation = 0,
  live = false,
  liveArms = [],
}: {
  type: number;
  rotation?: number;
  live?: boolean;
  liveArms?: readonly number[];
}) {
  if (type === 0) return <Eraser />;

  const normalizedRotation = ((rotation % 4) + 4) % 4;
  const drawTrack = (
    path: string,
    active: boolean,
    key: string,
    pulseAxis: 'vertical' | 'horizontal' = 'vertical'
  ) => (
    <g key={key} strokeLinecap="butt" strokeLinejoin="round">
      <path d={path} stroke="#21182b" strokeWidth="18" />
      <path d={path} stroke={active ? '#ffe14d' : '#a99a3f'} strokeWidth="12" />
      <path d={path} stroke={active ? '#fff6a6' : '#d5c965'} strokeWidth="3" />
      {active && (
        <circle
          className={`trace-pulse trace-pulse-${pulseAxis}`}
          cx={pulseAxis === 'vertical' ? 32 : 12}
          cy={pulseAxis === 'vertical' ? 12 : 32}
          r="2.5"
          fill="#fffde1"
        />
      )}
    </g>
  );
  const caps =
    type === 1 || type === 5
      ? [[25, 1, 14, 9], [25, 54, 14, 9]]
      : type === 2
        ? [[25, 1, 14, 9], [54, 25, 9, 14]]
        : type === 3
          ? [[25, 1, 14, 9], [54, 25, 9, 14], [25, 54, 14, 9]]
          : [[25, 1, 14, 9], [54, 25, 9, 14], [25, 54, 14, 9], [1, 25, 9, 14]];

  return (
    <svg className="component" viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <g transform={`rotate(${normalizedRotation * 90} 32 32)`}>
        {type === 4 ? (
          <>
            {drawTrack('M32 5V59', liveArms.includes(0) || liveArms.includes(2), 'vertical')}
            {drawTrack('M5 32H22C22 19 42 19 42 32H59', liveArms.includes(1) || liveArms.includes(3), 'horizontal', 'horizontal')}
          </>
        ) : type === 1 ? (
          drawTrack('M32 5V59', live, 'conduit')
        ) : type === 2 ? (
          drawTrack('M32 5V27Q32 32 37 32H59', live, 'corner')
        ) : type === 3 ? (
          drawTrack('M32 5V59M32 32H59', live, 'splitter')
        ) : (
          <>
            {drawTrack('M32 5V48', live, 'diode')}
            <path d="M22 39L32 51L42 39" stroke="#28232f" strokeWidth="5" strokeLinejoin="round" />
            <path d="M22 39L32 51L42 39" stroke={live ? '#ddffda' : '#ffe081'} strokeWidth="3" strokeLinejoin="round" />
          </>
        )}
        {caps.map(([x, y, width, height], index) => (
          <rect
            key={index}
            x={x}
            y={y}
            width={width}
            height={height}
            rx="1"
            fill={live ? '#83efbc' : '#ffe081'}
            stroke="#302737"
            strokeWidth="2"
          />
        ))}
      </g>
    </svg>
  );
}

export function Device({
  kind,
  rotation = 0,
}: {
  kind: string;
  rotation?: number;
}) {
  return kind === 'source' ? (
    <Zap fill="currentColor" />
  ) : kind === 'booster' ? (
    <ChevronsUp />
  ) : kind === 'hazard' ? (
    <Skull />
  ) : kind === 'diode' ? (
    <ArrowDown style={{ transform: `rotate(${rotation * 90}deg)` }} />
  ) : (
    <RadioReceiver />
  );
}
