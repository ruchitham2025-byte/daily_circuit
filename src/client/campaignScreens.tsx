import { CalendarDays, ChevronRight, LockKeyhole, Zap } from 'lucide-react';
import { Device, Part } from './parts';
import { campaignBudget } from './rules';
import { prefersReducedMotion } from './motion';
import type { CampaignGrade } from './campaignProgress';
import type { Chapter, DailyLevel } from './puzzles.client';

type LockedTilePulse = { id: number; token: number };

type CampaignScreensProps = {
  view: 'chapterIntro' | 'sectors';
  level: DailyLevel;
  chapterInfo: Chapter | undefined;
  chapterDescription: string | undefined;
  campaignComplete: boolean;
  campaignLevels: readonly DailyLevel[];
  bestGrades: Readonly<Record<number, CampaignGrade>>;
  unlocked: number;
  lockedTilePulse: LockedTilePulse;
  chapter: number;
  nextMasteryLevel: DailyLevel | undefined;
  masteredSectors: number;
  onSetChapter: (chapter: number) => void;
  onLockedTile: (levelId: number) => void;
  hasSeenUnlockGlow: (levelId: number) => boolean;
  rememberUnlockGlow: (levelId: number) => void;
  jump: (level: DailyLevel, freshReplay?: boolean) => void;
  openDaily: () => void;
  close: () => void;
};

const pad = (value: number) => String(value).padStart(2, '0');
const campaignChapters = [
  { id: 1, title: 'I · Voltage Drop', description: "Ohm's Law · trace resistance · 01–15" },
  { id: 2, title: 'II · Active Repeaters', description: 'Boosters and power rails · 16–30' },
  { id: 3, title: 'III · Parallel Bus', description: 'Shared trunks and splitters · 31–45' },
  { id: 4, title: 'IV · Fault Isolation', description: 'Hazard traps and safe detours · 46–60' },
  { id: 5, title: 'V · PCB Architecture', description: 'Bridge crossings and network cost · 61–75' },
] as const;

export function CampaignScreens({
  view,
  level,
  chapterInfo,
  chapterDescription,
  campaignComplete,
  campaignLevels,
  bestGrades,
  unlocked,
  lockedTilePulse,
  chapter,
  nextMasteryLevel,
  masteredSectors,
  onSetChapter,
  onLockedTile,
  hasSeenUnlockGlow,
  rememberUnlockGlow,
  jump,
  openDaily,
  close,
}: CampaignScreensProps) {
  if (view === 'chapterIntro') {
    if (!chapterInfo) return null;
    return (
      <section className="chapter-briefing">
        <span className="chapter-briefing-label">
          NEW SKILL · SECTORS {pad(chapterInfo.startLevel)}–{pad(chapterInfo.endLevel)}
        </span>
        <p className="chapter-briefing-concept">{chapterInfo.subtitle}</p>
        <p className="chapter-briefing-detail">{chapterDescription}</p>
        <div className={`chapter-demo chapter-demo-${chapterInfo.id}`} aria-hidden="true">
          <span className="chapter-demo-voltage">{chapterInfo.id === 2 ? '1V' : '5V'}</span>
          <span className="chapter-demo-trace"><i /></span>
          <span className={`chapter-demo-module chapter-demo-module-${chapterInfo.id}`}>
            {chapterInfo.id === 1 ? (
              '−1V'
            ) : chapterInfo.id === 2 ? (
              <Device kind="booster" />
            ) : chapterInfo.id === 3 ? (
              <Part type={3} />
            ) : chapterInfo.id === 4 ? (
              <Device kind="hazard" />
            ) : (
              <Part type={4} />
            )}
          </span>
          <span className="chapter-demo-trace"><i /></span>
          <span className="chapter-demo-target">RX</span>
        </div>
        <div className="chapter-briefing-note">
          <img src="/bench-bot.svg" alt="" loading="eager" fetchPriority="high" />
          <p>
            <b>SPARK&apos;S LAB NOTE</b>
            <span>{level.labNote}</span>
          </p>
        </div>
        <button
          className="primary"
          onClick={(event) => {
            event.stopPropagation();
            close();
          }}
        >
          Start Sector {pad(level.id)} <ChevronRight />
        </button>
      </section>
    );
  }

  return (
    <>
      {campaignComplete ? (
        <section className="campaign-mastery" aria-labelledby="mastery-title">
          <h3 id="mastery-title">{nextMasteryLevel ? 'Mastery run' : 'Grid Architect'}</h3>
          <p>
            All {campaignLevels.length} sectors cleared. {nextMasteryLevel
              ? 'Replay for S ranks without spending on hints. Your best ranks stay saved.'
              : 'You earned S rank in every sector. A fresh Daily Challenge arrives at midnight UTC.'}
          </p>
          <label className="mastery-meter">
            <span>S ranks <strong>{masteredSectors} / {campaignLevels.length}</strong></span>
            <progress value={masteredSectors} max={campaignLevels.length} />
          </label>
          {nextMasteryLevel && (
            <button className="primary" onClick={() => jump(nextMasteryLevel, true)}>
              <Zap /> Replay Sector {pad(nextMasteryLevel.id)} for S rank
            </button>
          )}
          <button className={nextMasteryLevel ? 'secondary' : 'primary'} onClick={openDaily}>
            <CalendarDays /> Play today&apos;s circuit
          </button>
        </section>
      ) : (
        <p>
          Power every receiver without tripping a hazard or exceeding the hardware limit. From Sector 31, only an optimal build clears. Hints add to your rank cost, not the hardware limit.
        </p>
      )}
      <div className="chapter-tabs" role="tablist" aria-label="Campaign chapters">
        <span
          className="chapter-tab-indicator"
          aria-hidden="true"
          style={{
            transform: `translateX(calc(${(chapter - 1) * 100}% + ${(chapter - 1) * 5}px))`,
          }}
        />
        {campaignChapters.map((item) => (
          <button
            key={item.id}
            role="tab"
            aria-selected={chapter === item.id}
            className={chapter === item.id ? 'active' : ''}
            onClick={() => onSetChapter(item.id)}
          >
            <span className="chapter-tab-icon" aria-hidden="true">
              {item.id === 1 ? (
                <Device kind="source" />
              ) : item.id === 2 ? (
                <Device kind="booster" />
              ) : item.id === 3 ? (
                <Part type={3} />
              ) : item.id === 4 ? (
                <Device kind="hazard" />
              ) : (
                <Part type={4} />
              )}
            </span>
            {item.title}
            <small>{item.description}</small>
          </button>
        ))}
      </div>
      <div className="sector-grid">
        {campaignLevels
          .filter((item) => Math.ceil(item.id / 15) === chapter)
          .map((item) => {
            const bestGrade = bestGrades[item.id];
            const locked = item.id > unlocked;
            const showUnlockGlow =
              !locked &&
              item.id === unlocked &&
              !hasSeenUnlockGlow(item.id) &&
              !prefersReducedMotion();
            return (
              <button
                key={`${item.id}-${lockedTilePulse.id === item.id ? lockedTilePulse.token : 0}`}
                className={`${locked ? 'sector-locked' : ''}${showUnlockGlow ? ' unlock-glow-once' : ''}${lockedTilePulse.id === item.id ? ' locked-wobble' : ''}`}
                aria-disabled={locked}
                onAnimationEnd={(event) => {
                  if (event.animationName === 'unlock-tile-glow') {
                    rememberUnlockGlow(item.id);
                  }
                }}
                onClick={() => {
                  if (locked) {
                    onLockedTile(item.id);
                    return;
                  }
                  if (showUnlockGlow) rememberUnlockGlow(item.id);
                  jump(item);
                }}
                aria-label={`Sector ${item.id}, hardware limit ${campaignBudget(item.id, item.targetCost)}, ${
                  locked
                    ? 'locked'
                    : bestGrade
                      ? `best rank ${bestGrade}`
                      : 'not completed'
                }`}
              >
                {locked ? <LockKeyhole /> : <Zap />}
                <span className="sector-number">{pad(item.id)}</span>
                <small className="sector-target">LIMIT ${campaignBudget(item.id, item.targetCost)}</small>
                {bestGrade && (
                  <b
                    className={`rank-chip rank-${bestGrade.toLowerCase()}`}
                    aria-label={`${bestGrade} rank, ${
                      bestGrade === 'S' ? 3 : bestGrade === 'A' ? 2 : 1
                    } stars`}
                  >
                    <span aria-hidden="true">
                      {bestGrade === 'S' ? '★★★' : bestGrade === 'A' ? '★★' : '★'}
                    </span>
                    {bestGrade}
                  </b>
                )}
              </button>
            );
          })}
      </div>
    </>
  );
}
