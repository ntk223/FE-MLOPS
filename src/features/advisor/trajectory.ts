/** Body of GET /predictions/{m}/{p}/{s}/trajectory. Scores and thresholds are admin only. */
export interface TrajectoryPoint {
  cutoff_day: number;
  week: number;
  status: string;
  scored_at: string | null;
  risk_level?: string;
  risk_score?: number | null;
  threshold?: number | null;
}
export interface Trajectory {
  points: TrajectoryPoint[];
}

export const TRAJECTORY_POLL_MS = 5_000;

/** Loads now, then again `ms` after each answer, so requests never overlap. Returns stop. */
export function pollTrajectory(
  load: () => Promise<Trajectory>,
  onData: (data: Trajectory) => void,
  onError: (error: unknown) => void,
  ms: number = TRAJECTORY_POLL_MS,
): () => void {
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const run = (): void => {
    load()
      .then(
        (data) => {
          if (!stopped) onData(data);
        },
        (error: unknown) => {
          if (!stopped) onError(error);
        },
      )
      .finally(() => {
        if (!stopped) timer = setTimeout(run, ms);
      });
  };
  run();
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}

const LEVELS = ['Thấp', 'Trung bình', 'Cao'];

export interface PlotPoint {
  day: number;
  week: number;
  /** Height in [0, 1]: the score for admins, the level's rank for advisors. */
  y: number;
  /** That point's threshold; admin only. */
  threshold: number | null;
  text: string;
  level: string | null;
  scored_at: string | null;
}

export const weekOfDay = (day: number): number => Math.floor(day / 7) + 1;
const percent = (value: number): string => `${Math.round(value * 100)}%`;

/** Points that carry a result, oldest day first. */
export function plotPoints(points: TrajectoryPoint[]): PlotPoint[] {
  return points
    .flatMap((p): PlotPoint[] => {
      const base = { day: p.cutoff_day, week: weekOfDay(p.cutoff_day), scored_at: p.scored_at };
      if (p.status !== 'scored') return [];
      if (p.risk_level !== undefined) {
        const rank = LEVELS.indexOf(p.risk_level);
        return rank < 0 ? [] : [{ ...base, y: rank / 2, threshold: null, text: p.risk_level, level: p.risk_level }];
      }
      if (p.risk_score == null) return [];
      return [{ ...base, y: p.risk_score, threshold: p.threshold ?? null, text: percent(p.risk_score), level: null }];
    })
    .sort((a, b) => a.day - b.day);
}

/** The latest point against the one before it, in words. */
export function changeText(points: PlotPoint[]): string {
  const last = points.at(-1);
  const previous = points.at(-2);
  if (!last || !previous) return 'Chưa có điểm trước để so sánh';
  if (last.level !== null) {
    if (last.y === previous.y) return 'Không đổi so với điểm trước';
    return `${last.y > previous.y ? 'Tăng' : 'Giảm'} từ mức ${previous.text} so với điểm trước`;
  }
  const delta = Math.round(last.y * 100) - Math.round(previous.y * 100);
  if (delta === 0) return 'Không đổi so với điểm trước';
  return `${delta > 0 ? 'Tăng' : 'Giảm'} ${Math.abs(delta)} điểm % so với điểm trước`;
}
