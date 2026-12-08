import catalog from './sectors.json' with { type: 'json' };
import type { Puzzle } from './rules.ts';
import { solveCampaign } from './campaignSolver.ts';

export type Chapter = {
  id: number;
  title: string;
  subtitle: string;
  startLevel: number;
  endLevel: number;
};

export const CHAPTERS: readonly Chapter[] = [
  { id: 1, title: 'VOLTAGE DROP', subtitle: "Ohm's Law and trace resistance", startLevel: 1, endLevel: 15 },
  { id: 2, title: 'ACTIVE REPEATERS', subtitle: 'Boosters and power rails', startLevel: 16, endLevel: 30 },
  { id: 3, title: 'PARALLEL BUS', subtitle: 'Shared trunks and splitters', startLevel: 31, endLevel: 45 },
  { id: 4, title: 'FAULT ISOLATION', subtitle: 'Hazards, clearance, and diodes', startLevel: 46, endLevel: 60 },
  { id: 5, title: 'PCB ARCHITECTURE', subtitle: 'Shared networks and crossovers', startLevel: 61, endLevel: 75 },
];

export const getChapterForLevel = (levelId: number): Chapter | undefined =>
  CHAPTERS.find((c) => levelId >= c.startLevel && levelId <= c.endLevel);
export const CAMPAIGN_LEVEL_COUNT = 75;
export const DAILY_LEVEL_ID = CAMPAIGN_LEVEL_COUNT + 1;
export type DailyLevel = Puzzle & {
  id: number;
  mode: 'daily' | 'campaign';
  title: string;
  date: string;
  targetCost: number;
  difficulty: string;
  labNote: string;
};
const sectors: DailyLevel[] = catalog.map((level) => ({
  ...level,
  mode: 'campaign',
}));
export const getCampaignLevels = () => sectors;
const dailySolutions = new Map<number, Map<number, { type: number; rotation: number }>>();
const DAILY_LAUNCH_DAY = Date.UTC(2026, 11, 8) / 86400000;

export function dailyLayout(now = new Date()) {
  const day = Math.floor(now.getTime() / 86400000);
  const sequence = ((day - DAILY_LAUNCH_DAY + 60) % CAMPAIGN_LEVEL_COUNT + CAMPAIGN_LEVEL_COUNT) % CAMPAIGN_LEVEL_COUNT;
  const template = sectors[sequence];
  if (!template) throw new Error(`No campaign sector is available for daily sequence ${sequence}.`);

  const level: DailyLevel = {
    ...template,
    id: DAILY_LEVEL_ID,
    title: 'Daily Circuit',
    mode: 'daily',
    date: now.toISOString().slice(0, 10),
  };

  const cachedSolution = dailySolutions.get(template.id);
  if (cachedSolution) return { level, solution: new Map(cachedSolution) };

  const proof = solveCampaign(template, template.targetCost);
  if (!proof || proof.cost !== template.targetCost) {
    throw new Error(`Daily campaign sector ${template.id} has no verified optimal route.`);
  }
  const solution = new Map<number, { type: number; rotation: number }>();
  proof.placements.forEach((placement, index) => {
    if (placement.fixed === 'none' && placement.type > 0) {
      solution.set(index, { type: placement.type, rotation: placement.rotation });
    }
  });
  dailySolutions.set(template.id, solution);
  return { level, solution: new Map(solution) };
}
export const getDailyLevel = (now = new Date()) => dailyLayout(now).level;
export const getLevelById = (id: number) =>
  id === DAILY_LEVEL_ID ? getDailyLevel() : sectors.find((l) => l.id === id);
