import {
  lazy,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { createRoot } from 'react-dom/client';
import {
  Zap,
  Volume2,
  VolumeX,
  BookOpen,
  CalendarDays,
  Layers,
  Undo2,
  RotateCcw,
  Lightbulb,
  SlidersHorizontal,
  CircleHelp,
  Radio,
  Target,
  Coins,
  X,
  Check,
  MousePointer2,
  ChevronRight,
} from 'lucide-react';
import {
  getDailyLevel,
  getCampaignLevels,
  getChapterForLevel,
  type DailyLevel,
} from './puzzles.client';
import { campaignBudget, clearanceFor, evaluate, type Placement } from './rules';
import { Board } from './board';
import { currentPathSteps } from './currentPath';
import { motionDuration, prefersReducedMotion } from './motion';
import { Part, Device } from './parts';
import { names } from './rules';
import {
  playSound,
  getSoundEnabled,
  setSoundEnabled,
  triggerHaptic,
} from './audio';
import {
  getDailyState,
  submitScore,
  subscribeDailyState,
} from './dailyState';
import {
  refreshCampaignProgress,
  recordCampaignCompletion,
  getCampaignProgress,
  subscribeCampaignProgress,
} from './campaignProgress';
import './index.css';
const pad = (v: number) => String(v).padStart(2, '0');
const DAILY_LAUNCH_DAY = Date.UTC(2026, 11, 8);
type CircuitGrade = 'S' | 'A' | 'B' | 'C';
type SparkReactionKind = 'idle' | 'hint' | 'win' | 'fail' | 's-rank';
type TileFeedbackAction = {
  index: number;
  kind: 'place' | 'rotate' | 'erase' | 'invalid';
};
type HintPlacement = { type: number; rotation: number };
const isHintResponse = (
  value: unknown,
  expectedLength: number
): value is { success: true; placements: HintPlacement[] } => {
  if (
    typeof value !== 'object' ||
    value === null ||
    !('success' in value) ||
    value.success !== true ||
    !('placements' in value) ||
    !Array.isArray(value.placements) ||
    value.placements.length !== expectedLength
  ) {
    return false;
  }
  return value.placements.every(
    (placement) =>
      typeof placement === 'object' &&
      placement !== null &&
      'type' in placement &&
      typeof placement.type === 'number' &&
      Number.isSafeInteger(placement.type) &&
      placement.type >= 0 &&
      placement.type <= 5 &&
      'rotation' in placement &&
      typeof placement.rotation === 'number' &&
      Number.isSafeInteger(placement.rotation) &&
      placement.rotation >= 0 &&
      placement.rotation <= 3
  );
};
const dailyChallengeNumber = (date: Date): number => {
  const dateAtUtcMidnight = Date.UTC(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate()
  );
  return Math.max(1, Math.floor((dateAtUtcMidnight - DAILY_LAUNCH_DAY) / 86400000) + 1);
};
const dailyDateLabel = (date: string): string => {
  const parsed = new Date(`${date}T00:00:00Z`);
  return `${parsed.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' }).toUpperCase()} ${pad(parsed.getUTCDate())}`;
};
const prices = [0, 10, 15, 25, 30];
const gradeForCost = (cost: number, target: number): 'S' | 'A' | 'B' | 'C' =>
  cost <= target
    ? 'S'
    : cost <= target * 1.15
      ? 'A'
      : cost <= target * 1.3
        ? 'B'
        : 'C';
const gradeOrder = { S: 0, A: 1, B: 2, C: 3 };
const chapterDescriptions: Record<number, string> = {
  1: "Ohm's Law · trace resistance · 01–15",
  2: 'Boosters and power rails · 16–30',
  3: 'Shared trunks and splitters · 31–45',
  4: 'Hazard traps and safe detours · 46–60',
  5: 'Bridge crossings and network cost · 61–75',
};
const CampaignScreens = lazy(async () => {
  const module = await import('./campaignScreens');
  return { default: module.CampaignScreens };
});
const seenChapterIntros = new Set<number>();
const chapterIntroStorageKey = (chapterId: number) =>
  `daily-circuit:chapter-intro:${chapterId}`;
const hasSeenChapterIntro = (chapterId: number) => {
  if (seenChapterIntros.has(chapterId)) return true;
  try {
    if (window.localStorage.getItem(chapterIntroStorageKey(chapterId)) === 'seen') {
      seenChapterIntros.add(chapterId);
      return true;
    }
  } catch {
    return false;
  }
  return false;
};
const rememberChapterIntro = (chapterId: number) => {
  seenChapterIntros.add(chapterId);
  try {
    window.localStorage.setItem(chapterIntroStorageKey(chapterId), 'seen');
  } catch {
    return;
  }
};
const seenUnlockGlows = new Set<number>();
const unlockGlowStorageKey = (levelId: number) =>
  `daily-circuit:unlock-glow:${levelId}`;
const hasSeenUnlockGlow = (levelId: number) => {
  if (seenUnlockGlows.has(levelId)) return true;
  try {
    if (window.localStorage.getItem(unlockGlowStorageKey(levelId)) === 'seen') {
      seenUnlockGlows.add(levelId);
      return true;
    }
  } catch {
    return false;
  }
  return false;
};
const rememberUnlockGlow = (levelId: number) => {
  seenUnlockGlows.add(levelId);
  try {
    window.localStorage.setItem(unlockGlowStorageKey(levelId), 'seen');
  } catch {
    return;
  }
};
const FIRST_TAP_GUIDE_KEY = 'daily-circuit:first-tap-sector-1';
let hasSeenFirstTapGuideInMemory = false;
const hasSeenFirstTapGuide = () => {
  if (hasSeenFirstTapGuideInMemory) return true;
  try {
    hasSeenFirstTapGuideInMemory =
      window.localStorage.getItem(FIRST_TAP_GUIDE_KEY) === 'seen';
  } catch {
    return false;
  }
  return hasSeenFirstTapGuideInMemory;
};
const rememberFirstTapGuide = () => {
  hasSeenFirstTapGuideInMemory = true;
  try {
    window.localStorage.setItem(FIRST_TAP_GUIDE_KEY, 'seen');
  } catch {
    return;
  }
};
const quips = {
  idle: [
    "Coffee's hot, soldering iron's hotter.",
    "Let's wire this before my warranty expires.",
    "I was promised a snack break after this circuit.",
    "Tiny wires, enormous responsibility.",
    'The board looks oddly confident. I respect that.',
    'I checked the wiring manual. It was mostly doodles.',
    'New plan: route, glow, look brilliant.',
    'Some robots dream of oil. I dream of clean traces.',
    'Solder check. Spark check. We are emotionally ready.',
    'The shortest route is usually cleverer than it looks.',
  ],
  chaos: [
    'Are we powering one receiver or the entire city?',
    "That's a LOT of splitters. Bold strategy.",
    'My budget meter is crying right now.',
    'At this rate, the wires need their own wires.',
    'My spreadsheet just filed a complaint.',
    'We may have accidentally invented a small power grid.',
    'That is not efficiency. That is circuitry with confidence.',
    'Bold wiring! Slightly expensive wiring.',
    'The target cost is waving a tiny white flag.',
    'Every extra splitter has a part in this malfunction.',
  ],
  hazard: [
    'ABORT! That red skull is spicy!',
    'Congrats, you invented smoke.',
    'My circuits are tingling and NOT in a good way.',
    'That hazard has terrible workplace manners.',
    'Red skull connected. Red alarm activated.',
    'The hazard says hello! We do not say hello back.',
    'We have achieved maximum dramatic danger.',
    'Please tell the smoke that it is not invited.',
    'That circuit has entered its villain era.',
    'Nope! Nope! The spicy red tile wins this round.',
  ],
  receiver: [
    'Boom! One receiver awake!',
    'Pure voltage poetry.',
    'A little current, a lot of applause!',
    'That receiver is positively glowing!',
    'Green light, no problem.',
    'Voltage has entered the chat.',
    'Receiver online. I will try to act casual.',
    'That was one beautifully powered connection.',
    'Look at that glow. Showtime!',
    'The grid approves of our tiny electrical decisions.',
  ],
  hint: [
    'No shame in the +5 shortcut.',
    'A tiny hint never hurt a circuit.',
    'Consider it consulting from your favorite robot.',
    'The hint is a tool, not a personality flaw.',
    'Five credits for a second pair of robot eyes.',
    'Even geniuses appreciate a breadcrumb.',
    'Call it expert guidance from Spark Inc.',
    'A shortcut? I prefer "alternative solution."',
  ],
  undo: [
    "Ctrl+Z is my favorite engineering tool too.",
    'Undo: the official button for "that was a test."',
    'No worries. Even robots misplace a wire.',
    'Reversing engineering is still engineering.',
    'A clean undo is basically time travel.',
    'That tile was just a temporary very bad decision.',
    'We are not stuck. We are revisiting options.',
    'The wire has not forgiven you, but I have.',
  ],
  winS: [
    'S-rank! Even my warranty is impressed.',
    'Flawless! I shall tell the other toasters.',
    'S-rank. The circuit is so clean it reflects light.',
    'Perfect build. My robot applause is fully operational.',
    'Maximum rank, minimum waste. You magnificent engineer.',
    'That route deserves a tiny museum plaque.',
  ],
  winA: [
    'A-rank! So close, my little voltage virtuoso.',
    'Nearly perfect. I will only brag a medium amount.',
    'A-rank: professional, efficient, and mildly shiny.',
    'One polished trace away from legendary.',
    'Excellent work. The S-rank remains annoyingly available.',
    'That is a strong build with excellent paperwork energy.',
  ],
  winB: [
    'B-rank! Function over fashion. Very chic.',
    'Solid work! The budget would like a quick chat.',
    'B-rank: not perfect, but extremely get-it-done.',
    'The receiver is happy. The accountant is suspicious.',
    'A respectable build with a dramatic cost appendix.',
    'We solved it. Optimizing it is future-us territory.',
  ],
  winC: [
    'C-rank! It works, and that is legally a victory.',
    'We made it! Let’s pretend the extra parts were decorative.',
    'C-rank: the smoke stayed mostly inside the circuit.',
    'Victory! It may be inefficient, but it is definitely alive.',
    'The budget has filed for emotional leave.',
    'We did not win elegantly. We won historically.',
    'Congratulations, you unlocked "creative wiring."',
  ],
} as const;
const pickQuip = (lines: readonly string[], previous = ''): string => {
  const options = lines.filter((line) => line !== previous);
  const selected = options[Math.floor(Math.random() * options.length)];
  return selected ?? lines[0] ?? '';
};
const createCircuitShareText = (
  level: DailyLevel,
  grid: readonly Placement[],
  grade: 'S' | 'A' | 'B' | 'C',
  cost: number,
  hints: number
): string => {
  const rows = Array.from({ length: level.size }, (_, row) =>
    grid
      .slice(row * level.size, (row + 1) * level.size)
      .map((placement) => {
        if (placement.fixed === 'source') return '⚡';
        if (placement.fixed === 'target') return '🟩';
        if (placement.fixed === 'booster') return '🟦';
        if (placement.fixed === 'hazard') return '🟥';
        if (placement.fixed === 'diode') return '➡️';
        if (placement.fixed === 'wall') return '⬛';
        return '⬜';
      })
      .join('')
  );
  const dailyId = pad(dailyChallengeNumber(new Date(level.date)));
  const title =
    level.mode === 'daily' ? `#${dailyId}` : `· ${level.title}`;

  return (
    `⚡ DAILY CIRCUIT ${title} ⚡\n` +
    `${grade} RANK · ${cost}/${level.targetCost} COST · ${hints} HINTS\n` +
    `${rows.join('\n')}\n` +
    '⚡ Core  🟩 Receiver  🟦 Booster  🟥 Hazard  ⬛ Wall  ⬜ Route hidden'
  );
};
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isPlacement = (value: unknown): value is Placement =>
  isRecord(value) &&
  typeof value.type === 'number' &&
  [0, 1, 2, 3, 4, 5].includes(value.type) &&
  typeof value.rotation === 'number' &&
  [0, 1, 2, 3].includes(value.rotation) &&
  (value.fixed === 'none' ||
    value.fixed === 'source' ||
    value.fixed === 'target' ||
    value.fixed === 'wall' ||
    value.fixed === 'booster' ||
    value.fixed === 'hazard' ||
    value.fixed === 'diode');
function initial(level: DailyLevel): Placement[] {
  const grid = Array.from({ length: level.size ** 2 }, (_, i): Placement => {
    const diode = level.diodes?.find((candidate) => candidate.index === i);
    return {
      fixed: diode
        ? 'diode'
        :
      i === level.source
        ? 'source'
        : level.targets.some((t) => t.index === i)
          ? 'target'
          : level.hazards.includes(i)
            ? 'hazard'
            : level.walls.includes(i)
              ? 'wall'
              : level.boosters.includes(i)
                ? 'booster'
                : 'none',
      type: diode ? 5 : 0,
      rotation: diode?.rotation ?? 0,
    };
  });
  return grid;
}
function load(level: DailyLevel, key: string) {
  const base = initial(level);
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(key) || 'null');
    if (
      isRecord(saved) &&
      typeof saved.hints === 'number' &&
      Number.isSafeInteger(saved.hints) &&
      saved.hints >= 0 &&
      Array.isArray(saved.grid) &&
      saved.grid.length === base.length
    ) {
      const restoredGrid = saved.grid.filter(isPlacement);
      if (
        restoredGrid.length === saved.grid.length &&
        base.every((placement, index) => restoredGrid[index]?.fixed === placement.fixed)
      ) {
        return {
          grid: restoredGrid,
          hints: saved.hints,
          finished: saved.finished === true,
        };
      }
    }
  } catch {
    /* Optional device storage. */
  }
  return { grid: base, hints: 0, finished: false };
}
function Modal({
  title,
  eyebrow,
  children,
  close,
  className = '',
  dismissOnTap = false,
}: {
  title: string;
  eyebrow: string;
  children: ReactNode;
  close: () => void;
  className?: string;
  dismissOnTap?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    d?.showModal();
    return () => d?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={className}
      onCancel={close}
      onClick={dismissOnTap ? () => close() : undefined}
      aria-modal="true"
      aria-labelledby="dialog-title"
    >
      <div className="dialog-head">
        <span className="micro">DAILY CIRCUIT / {eyebrow}</span>
        <button
          className="mini"
          onClick={(event) => {
            playSound('ui');
            if (dismissOnTap) event.stopPropagation();
            close();
          }}
          aria-label="Close"
        >
          <X />
        </button>
      </div>
      <h2 id="dialog-title">{title}</h2>
      {children}
    </dialog>
  );
}
type CountUpKind = 'cost' | 'time' | 'number';
const formatCountUp = (value: number, kind: CountUpKind) =>
  kind === 'cost'
    ? `$${value}`
    : kind === 'time'
      ? `${Math.floor(value / 60)}:${pad(value % 60)}`
      : String(value);
function CountUp({ value, kind }: { value: number; kind: CountUpKind }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const target = Math.max(0, Math.floor(value));
    const duration = motionDuration('--motion-win-count', 520);
    if (duration <= 0) {
      element.textContent = formatCountUp(target, kind);
      return;
    }
    const startedAt = performance.now();
    let frame = 0;
    const animate = (now: number) => {
      const progress = Math.min(1, (now - startedAt) / duration);
      element.textContent = formatCountUp(Math.floor(target * progress), kind);
      if (progress < 1) frame = requestAnimationFrame(animate);
    };
    frame = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(frame);
  }, [kind, value]);
  return <b ref={ref}>{formatCountUp(0, kind)}</b>;
}
function OpeningScreen({
  onPlay,
  onCampaign,
  onGuide,
  onTelemetry,
}: {
  onPlay: () => void;
  onCampaign: () => void;
  onGuide: () => void;
  onTelemetry: () => void;
}) {
  const dailyLevel = getDailyLevel();
  const [greeting] = useState(() => pickQuip(quips.idle));
  const greetingElement = useRef<HTMLDivElement>(null);
  const dailySnapshot = useSyncExternalStore(subscribeDailyState, () =>
    getDailyState(1)
  );
  const firstRun =
    dailySnapshot.status === 'ready' &&
    dailySnapshot.data.playerStats.totalPuzzles === 0;
  useEffect(() => {
    if (firstRun) return;
    let currentGreeting = greeting;
    const timer = window.setInterval(() => {
      currentGreeting = pickQuip(quips.idle, currentGreeting);
      if (greetingElement.current) {
        greetingElement.current.textContent = `“${currentGreeting}”`;
      }
    }, 4200);
    return () => window.clearInterval(timer);
  }, [firstRun, greeting]);
  const streak =
    dailySnapshot.status === 'ready'
      ? dailySnapshot.data.playerStats.streak
      : 0;
  const dailyId = pad(dailyChallengeNumber(new Date(dailyLevel.date)));

  return (
    <section className="opening-screen" aria-label="Daily Circuit welcome">
      <div className="opening-traces" aria-hidden="true">
        <i /><i /><i /><i />
      </div>
      <div className="opening-led"><span /> BENCH POWERING UP</div>
      <div className="opening-mascot-card">
        <img src="/bench-bot.svg" alt="Spark, your cheerful workbench robot" loading="eager" fetchPriority="high" />
        <span>SPARK / CHIEF SOLDERER</span>
      </div>
      <div className="opening-greeting" ref={greetingElement}>
        “{firstRun ? 'First circuit? I’ll help you keep the current flowing.' : greeting}”
      </div>
      <div className="opening-title">
        <span className="opening-mark"><Zap fill="currentColor" /></span>
        <div>
          <h1>DAILY CIRCUIT</h1>
          <p>YOUR POCKET-SIZED POWER LAB</p>
        </div>
      </div>
      <div className="opening-meta">
        <span>TODAY’S CHALLENGE <b>#{dailyId}</b><time dateTime={dailyLevel.date}>{dailyDateLabel(dailyLevel.date)}</time></span>
        <button className="streak-chip" onClick={onTelemetry} title="View player telemetry">
          🔥 {streak}d
        </button>
      </div>
      <div className="opening-actions">
        <button className="opening-play" onClick={onPlay}>
          <Zap fill="currentColor" /> PLAY DAILY CHALLENGE
        </button>
        <button className="opening-campaign" onClick={onCampaign}>
          <Layers /> CAMPAIGN SECTORS
        </button>
        <button className="opening-guide" onClick={onGuide}>
          HOW TO PLAY <ChevronRight />
        </button>
      </div>
      <DailyCountdown />
    </section>
  );
}

function nextDailyLabel() {
  const now = new Date();
  const nextUtcMidnight = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate() + 1
  );
  const minutesLeft = Math.max(
    0,
    Math.ceil((nextUtcMidnight - now.getTime()) / 60_000)
  );
  const hours = String(Math.floor(minutesLeft / 60)).padStart(2, '0');
  const minutes = String(minutesLeft % 60).padStart(2, '0');
  return `Next daily in ${hours}:${minutes}`;
}

function DailyCountdown() {
  const countdown = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const update = () => {
      if (countdown.current) countdown.current.textContent = nextDailyLabel();
    };
    update();
    const timer = window.setInterval(update, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <span ref={countdown} className="daily-countdown">
      {nextDailyLabel()}
    </span>
  );
}

function BootScreen({ onComplete }: { onComplete: () => void }) {
  const [phase, setPhase] = useState(0);
  useEffect(() => {
    const wakeTimer = window.setTimeout(() => setPhase(1), 160);
    const readyTimer = window.setTimeout(() => setPhase(2), 360);
    const finishTimer = window.setTimeout(onComplete, 600);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onComplete();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(wakeTimer);
      window.clearTimeout(readyTimer);
      window.clearTimeout(finishTimer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onComplete]);

  const status =
    phase === 0
      ? 'CALIBRATING CORE...'
      : phase === 1
        ? 'WAKING SPARK...'
        : 'READY';

  return (
    <section
      className="boot-screen"
      aria-label="Daily Circuit boot sequence"
      onClick={onComplete}
    >
      <div className={`boot-panel phase-${phase}`}>
        <div className="boot-mark"><Zap fill="currentColor" /></div>
        <p className="boot-kicker">DAILY CIRCUIT / POWER-UP</p>
        <h1>BENCH SYSTEMS</h1>
        <div className="boot-mascot">
          <img src="/bench-bot.svg" alt="Spark is booting up" loading="eager" fetchPriority="high" />
        </div>
        <div className="boot-voltage"><span>0V</span><span>5V</span></div>
        <div className="boot-charge" aria-label="Charging from zero to five volts">
          <span />
          <i />
        </div>
        <p className="boot-status" aria-live="polite">{status}</p>
        <button type="button" className="boot-skip">SKIP BOOT · ESC</button>
      </div>
    </section>
  );
}
function Workbench({
  level,
  change,
  freshReplay,
  launchCampaign = false,
  launchGuide = false,
  launchTelemetry = false,
  onLaunchComplete,
  onGuideComplete,
  onTelemetryComplete,
}: {
  level: DailyLevel;
  change: (level: DailyLevel, freshReplay?: boolean) => void;
  freshReplay: boolean;
  launchCampaign?: boolean;
  launchGuide?: boolean;
  launchTelemetry?: boolean;
  onLaunchComplete: () => void;
  onGuideComplete: () => void;
  onTelemetryComplete: () => void;
}) {
  const daily = level.mode === 'daily',
    key = `dc:bench:${daily ? 4 : 7}:${level.date}`;
  const chapterInfo = daily ? undefined : getChapterForLevel(level.id);
  const chapterDescription = chapterInfo
    ? chapterDescriptions[chapterInfo.id]
    : undefined;
  const hardwareLimit = daily ? Infinity : campaignBudget(level.id, level.targetCost);
  const partTypes = daily || level.id >= 31 ? [1, 2, 3, 0] : [1, 2, 0];
  const [saved] = useState(() =>
    freshReplay ? { grid: initial(level), hints: 0, finished: false } : load(level, key)
  );
  const [grid, setGrid] = useState(saved.grid),
    [hints, setHints] = useState(saved.hints),
    [finished, setFinished] = useState(saved.finished);
  const [winSequence, setWinSequence] = useState<{
    arrivals: Map<number, number>;
    duration: number;
    grade: CircuitGrade;
  } | null>(null);
  const [tool, setTool] = useState(1),
    [history, setHistory] = useState<Placement[][]>([]),
    [modal, setModal] = useState(() =>
      launchCampaign
        ? 'sectors'
        : launchGuide
          ? 'help'
          : launchTelemetry
            ? 'stats'
            : chapterInfo &&
                level.id === chapterInfo.startLevel &&
                !hasSeenChapterIntro(chapterInfo.id)
              ? 'chapterIntro'
              : ''
    ),
    [chapter, setChapter] = useState(1),
    [lockedTilePulse, setLockedTilePulse] = useState({ id: 0, token: 0 }),
    [optimizeMode, setOptimizeMode] = useState(false),
    [sound, setSound] = useState(getSoundEnabled),
    [notice, setNotice] = useState(''),
    [sparkExpanded, setSparkExpanded] = useState(false),
    [commentary, setCommentary] = useState(() => pickQuip(quips.idle)),
    [streakOverride, setStreakOverride] = useState<number | null>(null),
    [streakPulse, setStreakPulse] = useState(0);
  const activeTool =
    partTypes.includes(tool) ||
    (level.requiredParts?.includes(4) === true && tool === 4)
      ? tool
      : 1;
  const [openedAt] = useState(() => Date.now());
  const started = useRef(openedAt);
  const winTimer = useRef<number | null>(null);
  const confettiCanvas = useRef<HTMLCanvasElement | null>(null);
  const hintRequest = useRef(0);
  const [celebrationRank, setCelebrationRank] =
    useState<CircuitGrade | null>(null);
  const feedbackToken = useRef(0);
  const undoHighlightTimer = useRef<number | null>(null);
  const [completionSeconds, setCompletionSeconds] = useState(0);
  const [tileFeedback, setTileFeedback] = useState<
    (TileFeedbackAction & { token: number }) | null
  >(null);
  const [hazardPulse, setHazardPulse] = useState(0);
  const [undoPulse, setUndoPulse] = useState(0);
  const [undoHighlighted, setUndoHighlighted] = useState(false);
  const [budgetPulse, setBudgetPulse] = useState(0);
  const [sparkReaction, setSparkReaction] = useState<{
    kind: SparkReactionKind;
    token: number;
  }>({ kind: 'idle', token: 0 });
  const sparkReactionCounter = useRef(0);
  const result = useMemo(
    () => evaluate(level, grid, hints * 5),
    [level, grid, hints]
  );
  const firstTapIndex =
    !daily && level.id === 1 && !hasSeenFirstTapGuide() ? 7 : -1;
  const met = result.receivers.filter((r) => r.met).length;
  const grade = gradeForCost(result.totalCost, level.targetCost);
  const progress = useSyncExternalStore(
    subscribeCampaignProgress,
    getCampaignProgress
  );
  const dailySnapshot = useSyncExternalStore(subscribeDailyState, () =>
    getDailyState(1)
  );
  const streak =
    streakOverride ??
    (dailySnapshot.status === 'ready'
      ? dailySnapshot.data.playerStats.streak
      : 0);
  const dailyPlayerStats =
    dailySnapshot.status === 'ready'
      ? dailySnapshot.data.playerStats
      : undefined;
  const campaignLevels = getCampaignLevels();
  const campaignBestGrades = progress.status === 'ready' ? progress.data.bestGrades : {};
  const campaignGrades = Object.values(campaignBestGrades);
  const campaignSolved = campaignGrades.length;
  const campaignComplete = campaignSolved === campaignLevels.length;
  const masteredSectors = campaignGrades.filter((rank) => rank === 'S').length;
  const nextMasteryLevel = campaignComplete
    ? campaignLevels.find((candidate) => campaignBestGrades[candidate.id] !== 'S')
    : undefined;
  const dailyRank =
    dailyPlayerStats && dailyPlayerStats.totalPuzzles > 0
      ? dailyPlayerStats.efficiencyRating
      : '—';
  const campaignEfficiency =
    campaignSolved > 0
      ? `${Math.round(
          (campaignGrades.filter((campaignGrade) => campaignGrade === 'S')
            .length /
            campaignSolved) *
            100
        )}%`
      : '—';
  const unlocked =
    progress.status === 'ready' ? progress.data.unlockedThrough + 1 : 1;
  const clearance = clearanceFor(result, hardwareLimit);
  const isWin = clearance === 'clear';
  const sparkMood = isWin
    ? 'celebrate'
    : result.hazardPowered
      ? 'hazard'
      : met > 0
        ? 'powered'
        : 'idle';
  const sparkLine = commentary;
  const sparkReactionClass = `spark-reaction-${sparkReaction.kind}`;
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify({ grid, hints, finished }));
    } catch {
      /* Private browsing. */
    }
  }, [key, grid, hints, finished]);
  useEffect(() => {
    if (isWin || result.hazardPowered || met > 0 || modal) return;
    const timer = window.setInterval(() => {
      setCommentary((previous) => pickQuip(quips.idle, previous));
    }, 6500);
    return () => window.clearInterval(timer);
  }, [isWin, result.hazardPowered, met, modal]);
  useEffect(() => {
    if (launchCampaign || launchTelemetry) void refreshCampaignProgress();
  }, [launchCampaign, launchTelemetry]);
  useEffect(() => {
    if (modal !== 'win' || !celebrationRank || prefersReducedMotion()) return;
    const canvas = confettiCanvas.current;
    if (!canvas) return;
    const rankParticles: Record<CircuitGrade, number> = {
      S: 120,
      A: 84,
      B: 48,
      C: 18,
    };
    let cancelled = false;
    let reset: (() => void) | undefined;
    void import('canvas-confetti')
      .then(({ default: confetti }) => {
        if (cancelled) return;
        const instance = confetti.create(canvas, { resize: true, useWorker: false });
        reset = () => instance.reset();
        return instance({
          particleCount: rankParticles[celebrationRank],
          spread: celebrationRank === 'S' ? 78 : 58,
          startVelocity: celebrationRank === 'S' ? 34 : 26,
          gravity: 0.85,
          ticks: 135,
          scalar: 0.9,
          origin: { x: 0.5, y: 0.62 },
          colors: ['#ffda57', '#94d1ae', '#b19bd7', '#fff9e9'],
        });
      })
      .catch((error: unknown) => {
        console.error('Unable to load win confetti:', error);
      });
    return () => {
      cancelled = true;
      reset?.();
    };
  }, [modal, celebrationRank]);
  useEffect(
    () => () => {
      if (winTimer.current !== null) {
        window.clearTimeout(winTimer.current);
        winTimer.current = null;
      }
      if (undoHighlightTimer.current !== null) {
        window.clearTimeout(undoHighlightTimer.current);
        undoHighlightTimer.current = null;
      }
    },
    []
  );
  function cancelWinSequence() {
    if (winTimer.current !== null) {
      window.clearTimeout(winTimer.current);
      winTimer.current = null;
    }
    setWinSequence(null);
  }
  function triggerSparkReaction(kind: SparkReactionKind) {
    sparkReactionCounter.current += 1;
    setSparkReaction({ kind, token: sparkReactionCounter.current });
  }
  function triggerTileFeedback(action: TileFeedbackAction) {
    feedbackToken.current += 1;
    setTileFeedback({ ...action, token: feedbackToken.current });
  }
  function triggerHazardFeedback() {
    setHazardPulse((pulse) => pulse + 1);
    setUndoPulse((pulse) => pulse + 1);
    setUndoHighlighted(true);
    if (undoHighlightTimer.current !== null) {
      window.clearTimeout(undoHighlightTimer.current);
    }
    undoHighlightTimer.current = window.setTimeout(() => {
      undoHighlightTimer.current = null;
      setUndoHighlighted(false);
    }, 1400);
  }
  function playWinSequence(
    next: Placement[],
    evaluation: ReturnType<typeof evaluate>,
    replay: boolean,
    winningGrade: CircuitGrade
  ) {
    cancelWinSequence();
    const duration = motionDuration(
      replay ? '--motion-win-replay' : '--motion-win',
      replay ? 400 : 800
    );
    if (duration <= 0) {
      setCelebrationRank(winningGrade);
      setModal('win');
      return;
    }
    setWinSequence({
      arrivals: currentPathSteps(level, next, evaluation),
      duration,
      grade: winningGrade,
    });
    winTimer.current = window.setTimeout(() => {
      winTimer.current = null;
      setWinSequence(null);
      setCelebrationRank(winningGrade);
      setModal('win');
    }, duration);
  }
  function apply(
    next: Placement[],
    charged = hints,
    tileAction?: TileFeedbackAction
  ) {
    hintRequest.current += 1;
    setHistory((h) => [...h.slice(-79), grid]);
    setGrid(next);
    setHints(charged);
    const r = evaluate(level, next, charged * 5);
    const count = r.receivers.filter((v) => v.met).length;
    const nextClearance = clearanceFor(r, hardwareLimit);
    if (tileAction) {
      triggerTileFeedback({
        ...tileAction,
        kind: r.hazardPowered ? 'invalid' : tileAction.kind,
      });
    }
    if (r.hazardPowered) triggerHazardFeedback();
    if (!daily && r.hardwareCost > hardwareLimit) {
      setBudgetPulse((pulse) => pulse + 1);
    }
    if (nextClearance === 'clear') {
      const nextGrade = gradeForCost(r.totalCost, level.targetCost);
      triggerSparkReaction(nextGrade === 'S' ? 's-rank' : 'win');
      const firstCompletion = !finished;
      const replay =
        !firstCompletion ||
        (daily
          ? saved.finished
          : campaignBestGrades[level.id] !== undefined);
      const improvedRank = gradeOrder[nextGrade] < gradeOrder[grade];
      const durationSeconds = Math.max(
        0,
        Math.floor((Date.now() - started.current) / 1000)
      );
      setCompletionSeconds(durationSeconds);
      setCommentary(pickQuip(quips[`win${nextGrade}`], commentary));
      setFinished(true);
      if (firstCompletion || !isWin || improvedRank) {
        playWinSequence(next, r, replay, nextGrade);
        playSound('win');
        triggerHaptic([12, 35, 18]);
      }
      if (daily && firstCompletion) {
        void submitScore({
          levelId: 1,
          cost: r.totalCost,
          targetCost: level.targetCost,
          parts: next.filter((p) => p.fixed === 'none' && p.type > 0).length,
          hintsUsed: charged,
          durationSeconds,
        }).then(({ streak: nextStreak }) => {
          setStreakOverride(nextStreak);
          if (nextStreak > streak) {
            setStreakPulse((pulse) => pulse + 1);
          }
        });
      } else if (!daily && (firstCompletion || !isWin || improvedRank))
        void recordCampaignCompletion(
          level.id,
          nextGrade
        );
    } else if (r.hazardPowered) {
      triggerSparkReaction('fail');
      playSound('error');
      triggerHaptic(30);
      setCommentary(pickQuip(quips.hazard, commentary));
      setNotice('Overload! Disconnect the hazard.');
    } else if (nextClearance === 'over-budget') {
      triggerSparkReaction('fail');
      setCommentary(pickQuip(quips.chaos, commentary));
      setNotice(`All receivers online. Cut $${r.hardwareCost - hardwareLimit} to clear.`);
    } else if (count > met) {
      playSound('power');
      setCommentary(pickQuip(quips.receiver, commentary));
      setNotice('Receiver online!');
    } else {
      const splitters = next.filter(
        (placement) => placement.fixed === 'none' && placement.type === 3
      ).length;
      if (r.totalCost > level.targetCost * 1.5 || splitters >= 5) {
        setCommentary(pickQuip(quips.chaos, commentary));
      } else {
        setCommentary(pickQuip(quips.idle, commentary));
      }
    }
  }
  function tap(i: number, selected = activeTool) {
    const p = grid[i];
    if (!p) return;
    if (isWin && !optimizeMode) {
      setModal('win');
      return;
    }
    if (p.fixed !== 'none') {
      triggerTileFeedback({ index: i, kind: 'invalid' });
      setNotice(
        {
          wall: 'Blocked socket — route around it.',
          source: 'Core online. Sends 5V in every direction.',
          booster: 'Booster restores power to 5V.',
          hazard: 'Hazard! Keep power away.',
          target: `Receiver needs ${level.targets.find((t) => t.index === i)?.voltage}V.`,
          diode: `One-way diode. Current exits toward ${'NESW'[(p.rotation + 2) % 4]}.`,
        }[p.fixed]
      );
      playSound('error');
      triggerHaptic(30);
      return;
    }
    if (!selected && !p.type) return;
    const rotate = selected !== 0 && p.type === selected;
    const type = selected;
    const nextGrid = grid.map((c, j) =>
      j === i
        ? {
            ...c,
            type,
            rotation: rotate ? (p.rotation + 1) % 4 : 0,
          }
        : c
    );
    const candidate = nextGrid[i];
    if (
      firstTapIndex === i &&
      candidate?.fixed === 'none' &&
      candidate.type === 1 &&
      candidate.rotation % 2 === 1
    ) {
      rememberFirstTapGuide();
    }
    setNotice('');
    apply(nextGrid, hints, {
      index: i,
      kind: type === 0 ? 'erase' : rotate ? 'rotate' : 'place',
    });
    playSound(rotate ? 'rotate' : 'place');
    if (!rotate && type > 0) triggerHaptic(10);
  }
  function reset() {
    hintRequest.current += 1;
    cancelWinSequence();
    setTileFeedback(null);
    setUndoHighlighted(false);
    setCommentary(pickQuip(quips.idle, commentary));
    setGrid(initial(level));
    setHints(0);
    setHistory([]);
    setFinished(false);
    setOptimizeMode(false);
    setCompletionSeconds(0);
    setNotice('Fresh board. Ready to route.');
    setModal('');
    started.current = Date.now();
  }
  async function hint() {
    if (isWin && !optimizeMode) return;
    const requestId = hintRequest.current + 1;
    hintRequest.current = requestId;
    setNotice('Finding a safe route…');
    let route: HintPlacement[];
    try {
      const response = await fetch('/api/hint', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          daily
            ? { mode: 'daily', levelId: level.id, date: level.date }
            : { mode: 'campaign', levelId: level.id }
        ),
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) {
        throw new Error(`Hint request failed with status ${response.status}`);
      }
      const payload: unknown = await response.json();
      if (!isHintResponse(payload, level.size ** 2)) {
        throw new Error('Hint service returned an invalid route');
      }
      route = payload.placements;
    } catch (error: unknown) {
      if (requestId !== hintRequest.current) return;
      console.error('Unable to request a circuit hint:', error);
      setNotice('Could not load a hint. Please try again.');
      return;
    }
    if (requestId !== hintRequest.current) return;
    const idx = grid.findIndex((p, i) => {
      const s = route[i];
      return (
        p.fixed === 'none' &&
        s !== undefined &&
        s.type > 0 &&
        (s.type !== p.type ||
          (s.type === 1
            ? s.rotation % 2 !== p.rotation % 2
            : s.rotation !== p.rotation))
      );
    });
    if (idx < 0) {
      setNotice('Check for an extra connection to a hazard.');
      return;
    }
    const s = route[idx];
    if (!s) return;
    playSound('hint');
    triggerSparkReaction('hint');
    setNotice(
      `Hint fitted at ${String.fromCharCode(65 + Math.floor(idx / level.size))}${(idx % level.size) + 1}. +5 cost.`
    );
    apply(
      grid.map((p, i) =>
        i === idx ? { ...p, type: s.type, rotation: s.rotation } : p
      ),
      hints + 1,
      { index: idx, kind: 'place' }
    );
    setCommentary(pickQuip(quips.hint, commentary));
  }
  async function share() {
    const text = createCircuitShareText(
      level,
      grid,
      grade,
      result.totalCost,
      hints
    );
    setNotice('Your shareable circuit is ready.');
    try {
      if (navigator.share) {
        await navigator.share({ text });
        setNotice('Result shared.');
        return;
      }
    } catch (e) {
      if (e instanceof Error && e.name === 'AbortError') return;
    }
    try {
      await navigator.clipboard.writeText(text);
      setNotice('Circuit copied — paste it anywhere!');
    } catch {
      setNotice('Could not copy this result on the current device.');
    }
  }
  const openSectors = () => {
    void refreshCampaignProgress();
    if (!daily) setChapter(Math.ceil(level.id / 15));
    setModal('sectors');
  };
  const jump = (l: DailyLevel, freshReplay = false) => {
    setModal('');
    onLaunchComplete();
    onGuideComplete();
    onTelemetryComplete();
    change(l, freshReplay);
  };
  const closeModal = () => {
    playSound('ui');
    if (modal === 'chapterIntro' && chapterInfo) {
      rememberChapterIntro(chapterInfo.id);
    }
    setModal('');
    onLaunchComplete();
    onGuideComplete();
    onTelemetryComplete();
  };
  const nextCampaignId = daily
    ? progress.status === 'ready'
      ? progress.data.unlockedThrough + 1
      : 1
    : level.id + 1;
  const nextCampaignLevel = campaignComplete
    ? undefined
    : campaignLevels.find((candidate) => candidate.id === nextCampaignId);
  const campaignAction = nextCampaignLevel
    ? `Next Sector (#${pad(nextCampaignLevel.id)}) →`
    : 'View campaign results';
  const continueCampaign = () => {
    if (nextCampaignLevel) jump(nextCampaignLevel);
    else openSectors();
  };
  const openTelemetry = () => {
    void refreshCampaignProgress();
    setModal('stats');
  };
  const date = new Date(daily ? level.date : openedAt);
  const id = daily
    ? pad(dailyChallengeNumber(date))
    : pad(level.id);
  const elapsedSeconds = completionSeconds;
  return (
    <div
      className={`app${level.size >= 7 ? ' dense-matrix' : ''}${hazardPulse ? ` hazard-shake-${hazardPulse % 2 ? 'a' : 'b'}` : ''}`}
      onClickCapture={(event) => {
        if (!winSequence) return;
        const target = event.target;
        if (target instanceof Element && target.closest('[data-win-control]')) {
          return;
        }
        event.preventDefault();
        event.stopPropagation();
        cancelWinSequence();
        setCelebrationRank(winSequence.grade);
        setModal('win');
      }}
    >
      {hazardPulse > 0 && (
        <div key={hazardPulse} className="hazard-flash" aria-hidden="true" />
      )}
      <header>
        <div className="head-inner">
          <div className="brand">
            <span className="brand-mark">
              <Zap fill="currentColor" />
            </span>
            DAILY CIRCUIT
          </div>
          <nav>
            <button
              className={daily ? 'active' : ''}
              onClick={() => {
                playSound('ui');
                jump(getDailyLevel());
              }}
            >
              <CalendarDays />
              Daily
            </button>
            <button
              className={!daily ? 'active' : ''}
              onClick={() => {
                playSound('ui');
                openSectors();
              }}
            >
              <Layers />
              Campaign
            </button>
          </nav>
          <div className="header-tools">
            <button
              className="mini"
              aria-label={sound ? 'Mute sound' : 'Enable sound'}
              onClick={() => {
                if (sound) playSound('ui');
                setSoundEnabled(!sound);
                setSound(!sound);
                if (!sound) playSound('ui');
              }}
            >
              {sound ? <Volume2 /> : <VolumeX />}
            </button>
            <button
              className="help"
              aria-label="How to play"
              onClick={() => {
                playSound('ui');
                setModal('help');
              }}
            >
              <CircleHelp />
              <span>How to play</span>
            </button>
          </div>
        </div>
      </header>
      <main>
        <div className="intro">
          <div>
            <div className="eyebrow">
              <span className="led" /> WORKBENCH ONLINE
            </div>
            <h1>
              {daily ? 'Daily Challenge' : 'Campaign Sector'} <b>#{id}</b>
            </h1>
          </div>
          <div className="date-stamp">
            {daily && (
              <span className="date-calendar" title={`${level.date} UTC`}>
                <CalendarDays aria-hidden="true" />
                <time dateTime={level.date}>{level.date} UTC</time>
              </span>
            )}
            <button
              type="button"
              className="streak-chip"
              title="View player telemetry"
              onClick={openTelemetry}
            >
              <span
                key={streakPulse}
                className={
                  streakPulse > 0 ? 'streak-flame-increment' : undefined
                }
                aria-hidden="true"
              >
                🔥
              </span>{' '}
              {streak}d
            </button>
          </div>
        </div>
        <div className="desk">
          <section className="center" aria-label="Circuit board">
            <section className="mission-hud" aria-label="Circuit budget">
              <div className="hud">
                <div className={!daily && result.hardwareCost > hardwareLimit ? 'hardware-over' : undefined}>
                  <label><Coins />{daily ? 'Cost' : 'Hardware'}</label>
                  <strong>${daily ? result.totalCost : result.hardwareCost}</strong>
                </div>
                <div>
                  <label><Target />{daily ? 'Target' : 'Limit'}</label>
                  <strong>${daily ? level.targetCost : hardwareLimit}</strong>
                </div>
                <div>
                  <label><Radio />Receivers</label>
                  <strong>{met}/{level.targets.length}</strong>
                </div>
              </div>
              <div
                key={budgetPulse}
                className={`budget-bar rank-${grade.toLowerCase()}${budgetPulse ? ' over-limit-pulse' : ''}`}
                aria-label={`Current budget rank ${grade}`}
              >
                <div className="budget-track">
                  <span className="budget-s" />
                  <span className="budget-a" />
                  <span className="budget-b" />
                  <span className="budget-c" />
                  <div className="budget-labels">
                    <span>S</span><span>A</span><span>B</span><span>C</span>
                    <b>{grade}</b>
                  </div>
                  <i style={{ left: `${Math.min(100, (result.totalCost / (level.targetCost * 1.3)) * 100)}%` }} />
                </div>
              </div>
            </section>
            <div className={`spark-buddy ${sparkMood} ${sparkReactionClass}`} aria-live="polite">
              <div className="spark-avatar" key={sparkReaction.token}>
                <img src="/bench-bot.svg" alt="Spark the workbench robot" loading="eager" fetchPriority="high" />
              </div>
              <b className="spark-name">Spark</b>
              <span
                key={notice || level.labNote}
                className={`spark-speech${sparkExpanded ? ' expanded' : ''}`}
                title={level.labNote}
                role="button"
                tabIndex={0}
                aria-expanded={sparkExpanded}
                aria-label={sparkExpanded ? 'Collapse Spark note' : 'Expand Spark note'}
                onClick={() => setSparkExpanded((expanded) => !expanded)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    setSparkExpanded((expanded) => !expanded);
                  }
                }}
              >
                {notice || `LAB NOTE · ${level.labNote}`}
              </span>
            </div>
            <div className="board-slot">
              <Board
                level={level}
                grid={grid}
                result={result}
                onCell={tap}
                onErase={(index) => tap(index, 0)}
                firstTapIndex={firstTapIndex >= 0 ? firstTapIndex : undefined}
                winningPath={winSequence?.arrivals}
                winDurationMs={winSequence?.duration}
                tileFeedback={tileFeedback}
                onFeedbackComplete={(token) => {
                  setTileFeedback((current) =>
                    current?.token === token ? null : current
                  );
                }}
              />
            </div>
            <div className={`board-foot clearance-${clearance}`} role="status">
              <span className="led" />
              {clearance === 'overload' ? 'HAZARD TRIPPED' : clearance === 'over-budget' ? 'OVER HARDWARE LIMIT' : !result.requiredPartsMet ? 'BRIDGE REQUIRED' : isWin ? 'CIRCUIT COMPLETE' : 'ROUTING'}
              <span>{daily ? `${level.size} × ${level.size} GRID` : `PAR $${level.targetCost}`}</span>
              {isWin && (
                <button className="board-next" onClick={continueCampaign}>
                  {nextCampaignLevel ? 'Next' : 'Campaign results'} <ChevronRight />
                </button>
              )}
            </div>
          </section>
          <aside className="right">
            <section className="card tray">
              <h2>
                <SlidersHorizontal /> Parts tray
              </h2>
              <div className={`parts${level.requiredParts?.includes(4) ? ' has-bridge' : ''}`}>
                {partTypes.map((t) => (
                  <button
                    className={activeTool === t ? 'selected' : ''}
                    key={t}
                    aria-label={`${names[t] ?? 'Circuit part'}${t === 0 ? '' : `, $${prices[t] ?? 0}`}${activeTool === t ? ', selected' : ''}`}
                    aria-pressed={activeTool === t}
                    onClick={() => {
                      playSound('ui');
                      setTool(t);
                      setNotice('');
                    }}
                  >
                    <span className={'part-swatch swatch-' + t}>
                      <Part type={t} />
                    </span>
                    <span>
                      <strong>{names[t]}</strong>
                      {t > 0 && <small>${prices[t]}</small>}
                    </span>
                    {activeTool === t && <i />}
                  </button>
                ))}
                {level.requiredParts?.includes(4) && (
                  <button
                    className={tool === 4 ? 'selected' : ''}
                    type="button"
                    aria-label={`Crossover bridge, $30${tool === 4 ? ', selected' : ''}`}
                    aria-pressed={tool === 4}
                    onClick={() => {
                      playSound('ui');
                      setTool(4);
                      setNotice('');
                    }}
                  >
                    <span className="part-swatch swatch-4">
                      <Part type={4} />
                    </span>
                    <span>
                      <strong>Bridge</strong>
                      <small>$30</small>
                    </span>
                    {tool === 4 && <i />}
                  </button>
                )}
              </div>
            </section>
            <div className="actions">
              <button
                key={undoPulse}
                className={undoHighlighted ? 'undo-recovery' : ''}
                disabled={!history.length || (isWin && !optimizeMode && !winSequence)}
                data-win-control
                onClick={() => {
                  playSound('ui');
                  hintRequest.current += 1;
                  cancelWinSequence();
                  setUndoHighlighted(false);
                  setTileFeedback(null);
                  const previous = history[history.length - 1];
                  if (!previous) return;
                  setGrid(previous);
                  setHistory(history.slice(0, -1));
                  setCommentary(pickQuip(quips.undo, commentary));
                  setNotice('Last move undone.');
                }}
              >
                <Undo2 /> Undo
              </button>
              <button
                data-win-control
                onClick={() => {
                  playSound('ui');
                  cancelWinSequence();
                  setModal('reset');
                }}
              >
                <RotateCcw /> Reset
              </button>
              <button
                className="hint"
                disabled={isWin && !optimizeMode}
                onClick={hint}
              >
                <Lightbulb /> Hint <b>+5</b>
              </button>
            </div>
          </aside>
        </div>
        <footer aria-live="polite">
          <MousePointer2 />
          {notice || 'Power receivers · tap to place · tap again to rotate'}
        </footer>
      </main>
      {modal && (
        <Modal
          key={modal}
          className={modal === 'win' ? 'win-modal' : ''}
          dismissOnTap={modal === 'chapterIntro'}
          eyebrow={modal === 'chapterIntro' ? 'CHAPTER BRIEFING' : modal === 'help' ? 'FIELD MANUAL' : modal === 'sectors' ? 'CAMPAIGN SECTORS' : modal === 'reset' ? 'CONFIRM RESET' : modal === 'stats' ? 'PLAYER TELEMETRY' : 'MISSION REPORT'}
          title={
            modal === 'chapterIntro'
              ? `Chapter ${chapterInfo?.id ?? ''} · ${chapterInfo?.title ?? 'New sector'}`
              : modal === 'help'
              ? 'How to play'
              : modal === 'sectors'
                ? campaignComplete ? 'Campaign complete!' : 'Campaign sectors'
                : modal === 'reset'
                  ? 'Reset this circuit?'
                  : modal === 'stats'
                    ? 'Player telemetry'
                  : 'Circuit complete!'
          }
          close={closeModal}
        >
          {modal === 'chapterIntro' ? (
            <Suspense fallback={<p>Loading chapter briefing…</p>}>
              <CampaignScreens
                view="chapterIntro"
                level={level}
                chapterInfo={chapterInfo}
                chapterDescription={chapterDescription}
                campaignComplete={campaignComplete}
                campaignLevels={campaignLevels}
                bestGrades={campaignBestGrades}
                unlocked={unlocked}
                lockedTilePulse={lockedTilePulse}
                chapter={chapter}
                nextMasteryLevel={nextMasteryLevel}
                masteredSectors={masteredSectors}
                onSetChapter={(value) => setChapter(value)}
                onLockedTile={(id) =>
                  setLockedTilePulse((current) => ({
                    id,
                    token: current.token + 1,
                  }))
                }
                hasSeenUnlockGlow={hasSeenUnlockGlow}
                rememberUnlockGlow={rememberUnlockGlow}
                jump={jump}
                openDaily={() => jump(getDailyLevel())}
                close={closeModal}
              />
            </Suspense>
          ) : modal === 'help' ? (
            <section className="field-manual">
              <p className="manual-lede">Long traces model resistance: each tile drops 1V. Boosters restore rails, splitters share trunks, bridges isolate crossings, and clearance keeps copper away from faults.</p>
              <h3><BookOpen /> THE BOARD</h3>
              <div className="manual-grid">
                <div className="manual-item">
                  <span className="manual-tile wire"><Part type={1} rotation={1} /></span>
                  <span><b>Conduit</b><small>Straight-through connection.</small></span>
                </div>
                <div className="manual-item">
                  <span className="manual-tile wire"><Part type={2} /></span>
                  <span><b>Corner</b><small>Turns the current around a corner.</small></span>
                </div>
                <div className="manual-item">
                  <span className="manual-tile wire"><Part type={3} /></span>
                  <span><b>Splitter</b><small>Branches power in three directions.</small></span>
                </div>
                <div className="manual-item">
                  <span className="manual-tile wire"><Part type={4} /></span>
                  <span><b>Bridge · $30</b><small>Crosses two traces without joining them.</small></span>
                </div>
                <div className="manual-item">
                  <span className="manual-tile source"><Device kind="source" /><b>5V</b></span>
                  <span><b>5V Core</b><small>Sends power in every direction.</small></span>
                </div>
                <div className="manual-item">
                  <span className="manual-tile target"><Device kind="target" /><b>3V</b></span>
                  <span><b>Receiver</b><small>Deliver at least its marked voltage.</small></span>
                </div>
                <div className="manual-item">
                  <span className="manual-tile booster"><Device kind="booster" /><b>+5V</b></span>
                  <span><b>+5V Booster</b><small>Recharges incoming power to 5V.</small></span>
                </div>
                <div className="manual-item">
                  <span className="manual-tile hazard"><Device kind="hazard" /><b>!</b></span>
                  <span><b>Hazard</b><small>Any power here overloads the board.</small></span>
                </div>
                <div className="manual-item">
                  <span className="manual-tile wall"><i /></span>
                  <span><b>Blocked Wall</b><small>No connections pass through.</small></span>
                </div>
                <div className="manual-item">
                  <span className="manual-tile diode"><Device kind="diode" /></span>
                  <span><b>One-Way Diode</b><small>Passes current only in the arrow direction.</small></span>
                </div>
              </div>
              <h3><Zap /> VOLTAGE · −1V PER TILE</h3>
              <div className="voltage-strip decay-demo" aria-label="Voltage drops one volt per tile, from five volts to one volt">
                {[5, 4, 3, 2, 1].map((voltage, index) => (
                  <span className="voltage-step" key={voltage}>
                    <b>{index === 0 ? '⚡ ' : ''}{voltage}V</b>
                    {index < 4 && <i aria-hidden="true">→</i>}
                  </span>
                ))}
                <span className="current-pulse" aria-hidden="true" />
              </div>
              <div className="voltage-strip boost-strip" aria-label="A booster restores power to five volts">
                <span className="voltage-step"><b>1V</b><i aria-hidden="true">→</i></span>
                <span className="voltage-step booster-step"><b>+5V BOOSTER</b><i aria-hidden="true">→</i></span>
                <span className="voltage-step"><b>5V</b></span>
                <span className="boost-flash" aria-hidden="true" />
              </div>
              <h3><MousePointer2 /> CONTROLS</h3>
              <div className="controls-strip" aria-label="Tap to place or swap, tap with the same part selected to rotate, or right-click to erase">
                <span className="control-place"><b>TAP</b> Place or swap <MousePointer2 /></span>
                <span className="control-rotate"><b>SAME PART</b> Rotate <Part type={2} /></span>
                <span><b>ERASER</b> Or right-click <Part type={0} /></span>
              </div>
              <h3><Target /> RANK TIERS</h3>
              <div className="manual-ranks">
                <span className="manual-rank rank-s">S ≤ Target</span>
                <span className="manual-rank rank-a">A ≤ +15%</span>
                <span className="manual-rank rank-b">B ≤ +30%</span>
                <span className="manual-rank rank-c">C &gt; +30%</span>
                <span className="manual-rank hint-rank">Hint = +5</span>
              </div>
              <button className="primary" onClick={closeModal}>
                Back to the bench <ChevronRight />
              </button>
            </section>
          ) : modal === 'sectors' ? (
            <Suspense fallback={<p>Loading campaign sectors…</p>}>
              <CampaignScreens
                view="sectors"
                level={level}
                chapterInfo={chapterInfo}
                chapterDescription={chapterDescription}
                campaignComplete={campaignComplete}
                campaignLevels={campaignLevels}
                bestGrades={campaignBestGrades}
                unlocked={unlocked}
                lockedTilePulse={lockedTilePulse}
                chapter={chapter}
                nextMasteryLevel={nextMasteryLevel}
                masteredSectors={masteredSectors}
                onSetChapter={(value) => setChapter(value)}
                onLockedTile={(id) =>
                  setLockedTilePulse((current) => ({
                    id,
                    token: current.token + 1,
                  }))
                }
                hasSeenUnlockGlow={hasSeenUnlockGlow}
                rememberUnlockGlow={rememberUnlockGlow}
                jump={jump}
                openDaily={() => jump(getDailyLevel())}
                close={closeModal}
              />
            </Suspense>
          ) : modal === 'stats' ? (
            <div className="stats-modal">
              <div className="stats-grid">
                <div className="stats-card">
                  <span className="stats-label">Daily Streak</span>
                  <span className="stats-val">
                    🔥 {streak} <small>days</small>
                  </span>
                </div>
                <div className="stats-card">
                  <span className="stats-label">Sectors Cleared</span>
                  <span className="stats-val">
                    {campaignSolved > 0 ? campaignSolved : '—'}
                    <small> / {campaignLevels.length}</small>
                  </span>
                </div>
                <div className="stats-card">
                  <span className="stats-label">Daily Efficiency Rating</span>
                  <span
                    className={`stats-val${dailyRank === '—' ? '' : ` rank-${dailyRank.toLowerCase()}`}`}
                  >
                    {dailyRank === '—' ? '—' : `${dailyRank} TIER`}
                  </span>
                </div>
                <div className="stats-card">
                  <span className="stats-label">Campaign S-Rank Rate</span>
                  <span className="stats-val">{campaignEfficiency}</span>
                </div>
              </div>
              <p className="stats-note">
                {campaignSolved + (dailyPlayerStats?.totalPuzzles ?? 0) > 0
                  ? 'Telemetry updates as you complete daily puzzles and campaign sectors.'
                  : 'Your board is ready. Solve one Daily Circuit to start your stats and streak.'}
              </p>
              <button className="primary" onClick={closeModal}>
                Back to the workbench <ChevronRight />
              </button>
            </div>
          ) : modal === 'reset' ? (
            <>
              <p>
                This clears your placements and hint costs, not your completed
                sectors.
              </p>
              <button className="primary" onClick={reset}>
                Reset board
              </button>
              <button
                className="secondary"
                onClick={() => setModal(isWin ? 'win' : '')}
              >
                Keep playing
              </button>
            </>
          ) : (
            <div className="win-modal-content">
              <canvas
                ref={confettiCanvas}
                className="celebration-canvas"
                aria-hidden="true"
              />
              <div aria-hidden="true" className="spark-shower">
                {Array.from({ length: 26 }, (_, i) => (
                  <i
                    key={i}
                    style={{
                      left: `${(i * 37) % 100}%`,
                      background: ['#ffda57', '#94d1ae', '#b19bd7'][i % 3],
                      animationDelay: `${(i % 8) * 0.06}s`,
                    }}
                  />
                ))}
              </div>
              <div
                className={`win-badge rank-seal rank-${grade.toLowerCase()}`}
                onAnimationStart={(event) => {
                  if (event.animationName === 'rank-stamp') {
                    playSound('rank');
                  }
                }}
              >
                {grade}
              </div>
              <div className="win-spark">
                <img src="/bench-bot.svg" alt="Spark celebrates the completed circuit" loading="eager" fetchPriority="high" />
                <p>{sparkLine}</p>
              </div>
              <p>All {met} receivers online.</p>
              <div className="victory-stats" aria-label="Circuit telemetry">
                <div><small>COST / TARGET</small><b><CountUp value={result.totalCost} kind="cost" /> / ${level.targetCost}</b></div>
                <div><small>TIME</small><CountUp value={elapsedSeconds} kind="time" /></div>
                <div><small>HINTS</small><CountUp value={hints} kind="number" /></div>
                <div><small>RANK</small><b className={`rank-text rank-${grade.toLowerCase()}`}>{grade}</b></div>
              </div>
              <div
                className="victory-diagram"
                style={{ gridTemplateColumns: `repeat(${level.size}, minmax(0, 1fr))` }}
                aria-label="Solved circuit diagram"
              >
                {grid.map((placement, index) => (
                  <span
                    key={index}
                    className={[
                      placement.fixed === 'source'
                        ? 'core'
                        : placement.fixed === 'target'
                          ? 'receiver'
                          : placement.fixed === 'booster'
                            ? 'boost'
                            : placement.fixed === 'hazard'
                              ? 'hazard'
                              : placement.fixed === 'diode'
                                ? 'diode'
                              : placement.fixed === 'wall'
                                ? 'wall'
                                : result.voltages.has(index) && placement.type > 0
                                  ? 'powered'
                                  : '',
                    ].join(' ')}
                    title={placement.fixed === 'none' ? (placement.type > 0 ? names[placement.type] ?? 'Part' : 'Empty') : placement.fixed}
                  >
                    {placement.fixed === 'source'
                      ? '⚡'
                      : placement.fixed === 'target'
                        ? 'R'
                        : placement.fixed === 'booster'
                          ? '+'
                          : placement.fixed === 'hazard'
                            ? '!'
                            : placement.fixed === 'wall'
                              ? '×'
                                  : placement.fixed === 'diode'
                                    ? '→'
                              : placement.type > 0 && result.voltages.has(index)
                                ? '·'
                                : ''}
                  </span>
                ))}
              </div>
              <p aria-live="polite">{notice}</p>
              <div className="win-actions">
                <div className="win-secondary-actions">
              {daily && (
                <button className="secondary" onClick={openSectors}>
                  <Layers /> Campaign
                </button>
              )}
              {grade !== 'S' && (
                <button
                  className="secondary"
                  onClick={() => {
                    if (hints > 0) {
                      reset();
                      setNotice('S-rank replay: start fresh without hint costs.');
                      return;
                    }
                    setOptimizeMode(true);
                    setModal('');
                    setNotice('Optimization mode: the solved board is still yours to tune.');
                  }}
                >
                  <Zap /> {hints > 0 ? 'Replay' : 'Optimize'}
                </button>
              )}
              <button
                className="secondary"
                onClick={() => {
                  void import('./victoryCard')
                    .then(({ saveVictoryCard }) =>
                      saveVictoryCard({
                        level,
                        grid,
                        voltages: result.voltages,
                        grade,
                        cost: result.totalCost,
                      })
                    )
                    .then(() =>
                      setNotice('Victory card copied to the clipboard as a PNG.')
                    )
                    .catch((error: unknown) => {
                      console.error('Unable to save victory poster:', error);
                      setNotice('Could not save the PNG. Please try again.');
                    });
                }}
              >
                <Check /> Save
              </button>
              <button className="secondary share-result" onClick={() => void share()}>
                <Check /> Share
              </button>
                </div>
                <button className="primary progression-primary" onClick={continueCampaign}>
                  {campaignAction}
                </button>
              </div>
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}
export function App() {
  const [{ level, replayRevision, freshReplay }, setSession] = useState(() => ({
    level: getDailyLevel(),
    replayRevision: 0,
    freshReplay: false,
  }));
  const change = (next: DailyLevel, replay = false) => {
    setSession((current) => ({
      level: next,
      replayRevision: current.replayRevision + (replay ? 1 : 0),
      freshReplay: replay,
    }));
  };
  const [stage, setStage] = useState<'boot' | 'opening' | 'workbench'>('boot');
  const [launchCampaign, setLaunchCampaign] = useState(false);
  const [launchGuide, setLaunchGuide] = useState(false);
  const [launchTelemetry, setLaunchTelemetry] = useState(false);
  const openWorkbench = (launch: 'play' | 'campaign' | 'guide' | 'telemetry') => {
    setLaunchCampaign(launch === 'campaign');
    setLaunchGuide(launch === 'guide');
    setLaunchTelemetry(launch === 'telemetry');
    setStage('workbench');
  };
  return (
    <>
      {stage === 'workbench' && (
        <Workbench
        key={`${level.mode}-${level.id}-${level.date}-${replayRevision}-${launchCampaign}-${launchGuide}-${launchTelemetry}`}
        level={level}
        change={change}
        freshReplay={freshReplay}
          launchCampaign={launchCampaign}
          launchGuide={launchGuide}
          launchTelemetry={launchTelemetry}
          onLaunchComplete={() => setLaunchCampaign(false)}
          onGuideComplete={() => setLaunchGuide(false)}
          onTelemetryComplete={() => setLaunchTelemetry(false)}
        />
      )}
      {stage === 'boot' && <BootScreen onComplete={() => setStage('opening')} />}
      {stage === 'opening' && (
        <OpeningScreen
          onPlay={() => openWorkbench('play')}
          onCampaign={() => openWorkbench('campaign')}
          onGuide={() => openWorkbench('guide')}
          onTelemetry={() => openWorkbench('telemetry')}
        />
      )}
    </>
  );
}
const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('Daily Circuit root element was not found');
const root = createRoot(rootElement);
root.render(<App />);
if (import.meta.hot) {
  import.meta.hot.dispose(() => root.unmount());
}
