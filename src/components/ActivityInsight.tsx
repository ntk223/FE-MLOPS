import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent, ReactElement } from 'react';
import type {
  ActivityCategory,
  ActivityDay,
  ActivitySubmission,
  ActivitySummary,
  ActivityWeek,
  ClassMetric,
  ClassStatistics,
  StudentActivity,
} from '../api/client';
import { compareWithClass } from '../features/advisor/class-comparison';
import {
  axisMax,
  dayPosition,
  gapText,
  percentileText,
  recentChange,
  sinceLastActivity,
  submissionState,
  submittedText,
  weeklyHeadline,
} from '../features/advisor/activity-insight';
import type { Change, Gap } from '../features/advisor/activity-insight';
import { formatNumber } from '../features/advisor/work';
import { activityCategoryLabel } from '../pages/StudentDetailPage';
import { InfoTip } from './ui/InfoTip';
import { Panel } from './ui/Panel';
import { Table } from './ui/Table';
import ui from './ui/ui.module.css';
import styles from './ActivityInsight.module.css';

const TYPE_LABELS: Record<string, string> = { TMA: 'Bài giảng viên chấm', CMA: 'Bài máy chấm', Exam: 'Bài thi' };
const typeLabel = (type: string): string => TYPE_LABELS[type] ?? type;
const round = (value: number): number => Math.round(value * 10) / 10;
const optional = (value: number | null): string => (value === null ? '—' : formatNumber(value));
const classText = (value: number | null): string | null => (value === null ? null : formatNumber(value));

/** Class figures in plain words; the tip is one line. */
export const TYPICAL = { label: 'Sinh viên điển hình', tip: 'Mức ở giữa lớp: một nửa số sinh viên cao hơn, một nửa thấp hơn.' };
export const USUAL = { label: 'Khoảng thường gặp', tip: 'Một nửa số sinh viên trong lớp nằm trong khoảng này.' };
export const TYPICAL_DAYS = { label: 'Ngày của SV điển hình', tip: 'Số ngày có hoạt động của sinh viên ở giữa lớp.' };
export const NO_CLASS = 'Chưa có số liệu lớp để so sánh.';
export const SMALL_CLASS = 'Lớp quá nhỏ để so sánh.';

export function hasClassData(activity: StudentActivity): boolean {
  const s = activity.summary;
  return [
    ...activity.weeks.flatMap((w) => [w.classMedian, w.classP25, w.classP75, w.classMedianDaysActive]),
    ...activity.days.flatMap((d) => [d.classMedian, d.classP25, d.classP75]),
    ...activity.submissions.map((sub) => sub.classMedianScore),
    ...activity.activityBreakdown.map((c) => c.classMedianClicks),
    ...(s
      ? [
          s.classMedianClicks,
          s.classMedianDaysActive,
          s.classMedianAvgScore,
          s.classMedianSubmitted,
          s.classMedianDaysSinceActive,
          s.classMedianClicksW12,
          s.classMedianClicksW34,
          s.clicksPercentile,
          s.avgScorePercentile,
        ]
      : []),
  ].some((value) => value !== null && value !== undefined);
}

function StatCard({
  label,
  value,
  of,
  classValue,
  gap,
  percentile = '',
  average,
}: {
  label: string;
  value: string;
  of?: string;
  classValue: string | null;
  gap: Gap;
  percentile?: string;
  /** Class average; it also gives the comparison when the class median is unknown. */
  average?: { text: string; compare: string };
}): ReactElement {
  return (
    <li className={styles.card}>
      <span className={styles.cardLabel}>{label}</span>
      <strong className={styles.cardValue}>
        {value}
        {of && <small>{of}</small>}
      </strong>
      {classValue !== null && (
        <span className={ui.meta} title={TYPICAL.tip}>
          {TYPICAL.label}: {classValue}
        </span>
      )}
      {average && <span className={ui.meta}>Trung bình lớp: {average.text}</span>}
      {average && classValue === null ? (
        <span className={styles.level}>{average.compare}</span>
      ) : (
        gap.text !== 'Chưa đủ dữ liệu lớp' && <span className={gap.below ? styles.below : styles.level}>{gap.text}</span>
      )}
      {percentile && <span className={ui.meta}>{percentile}</span>}
    </li>
  );
}

const arrow = (change: Change): string => `${formatNumber(change.from)} → ${formatNumber(change.to)}`;

export function StatCards({ activity, classStats }: { activity: StudentActivity; classStats?: ClassStatistics }): ReactElement {
  const s: ActivitySummary | null = activity.summary;
  const recent = recentChange(s, activity.weeks);
  const since = sinceLastActivity(activity.days, activity.cutoffDay);
  const none: Gap = { text: 'Chưa có số liệu', below: false };
  const metrics = classStats?.metrics;
  const average = (metric: ClassMetric | undefined, value: number | null | undefined, unit: string) =>
    metric && { text: metric.mean === null ? 'chưa có' : formatNumber(round(metric.mean)), compare: compareWithClass(value, metric, unit) };
  // Own clicks cover days 0 to the cutoff; the class total also counts days before the course, so add the two halves.
  const early = metrics?.clicks_weeks_1_2;
  const late = metrics?.clicks_weeks_3_4;
  const clicks: ClassMetric | undefined = early &&
    late && { ...early, mean: early.mean === null || late.mean === null ? null : early.mean + late.mean };
  return (
    <div className={styles.cardsBox}>
      <ul className={styles.cards} aria-label="So với sinh viên điển hình">
        <StatCard
          label="Tổng lượt nhấp"
          value={s ? formatNumber(s.clicks) : '—'}
          classValue={classText(s?.classMedianClicks ?? null)}
          gap={s ? gapText(s.clicks, s.classMedianClicks, 'lượt') : none}
          percentile={percentileText(s?.clicksPercentile ?? null)}
          average={average(clicks, s?.clicks, 'lượt')}
        />
        <StatCard
          label="Ngày có hoạt động"
          value={s ? formatNumber(s.daysActive) : '—'}
          of={`/${activity.cutoffDay + 1}`}
          classValue={classText(s?.classMedianDaysActive ?? null)}
          gap={s ? gapText(s.daysActive, s.classMedianDaysActive, 'ngày', 'Ít hơn', 'Nhiều hơn') : none}
          average={average(metrics?.active_days, s?.daysActive, 'ngày')}
        />
        <StatCard
          label="Điểm trung bình"
          value={optional(s?.avgScore ?? null)}
          classValue={classText(s?.classMedianAvgScore ?? null)}
          gap={s ? gapText(s.avgScore, s.classMedianAvgScore, 'điểm') : none}
          percentile={percentileText(s?.avgScorePercentile ?? null)}
          average={average(metrics?.average_score, s?.avgScore, 'điểm')}
        />
        <StatCard
          label="Bài đã nộp"
          value={s ? formatNumber(s.submitted) : '—'}
          of={s ? `/${s.due}` : undefined}
          classValue={classText(s?.classMedianSubmitted ?? null)}
          gap={s ? submittedText(s.submitted, s.due) : none}
          average={average(metrics?.submitted_assignments, s?.submitted, 'bài')}
        />
        <StatCard
          label="Lượt nhấp: tuần 1–2 → tuần 3–4"
          value={recent.own ? arrow(recent.own) : '—'}
          classValue={recent.cls ? arrow(recent.cls) : null}
          gap={recent.gap}
          average={
            early && late && early.mean !== null && late.mean !== null
              ? {
                  text: arrow({ from: round(early.mean), to: round(late.mean) }),
                  compare: compareWithClass(recent.own?.to, late, 'lượt trong tuần 3–4'),
                }
              : undefined
          }
        />
        <StatCard
          label="Ngày từ lần hoạt động cuối"
          value={optional(since.days)}
          classValue={classText(s?.classMedianDaysSinceActive ?? null)}
          gap={since}
          average={average(metrics?.days_since_last_activity, since.days, 'ngày')}
        />
      </ul>
    </div>
  );
}

/** One x position of the activity chart: a day or a week bucket. */
interface Point {
  label: string;
  tick: string;
  fromDay: number;
  toDay: number;
  clicks: number;
  daysActive: number | null;
  classP25: number | null;
  classMedian: number | null;
  classP75: number | null;
  classDaysActive: number | null;
  classMean?: number | null;
}

export const weekPoints = (weeks: ActivityWeek[]): Point[] =>
  weeks.map((w) => ({ ...w, tick: w.label, classDaysActive: w.classMedianDaysActive }));

/** Adds the class mean of each position: the sum of the daily means it covers. */
export function withClassMean(points: Point[], daily: ClassStatistics['daily']): Point[] {
  return points.map((point) => {
    const days = daily.filter((d) => d.day >= point.fromDay && d.day <= point.toDay);
    return { ...point, classMean: days.length ? round(days.reduce((sum, d) => sum + d.meanClicks, 0)) : null };
  });
}

export const dayPoints = (days: ActivityDay[]): Point[] =>
  days.map((d) => ({
    ...d,
    label: `Ngày ${d.day}`,
    tick: String(d.day),
    fromDay: d.day,
    toDay: d.day,
    daysActive: null,
    classDaysActive: null,
  }));

const HEIGHT = 280;
const TOP = 24;
const BOTTOM = 28;
const LEFT = 44;
const RIGHT = 12;

export function TrendChart({
  points,
  unit,
  submissions,
}: {
  points: Point[];
  unit: 'ngày' | 'tuần';
  submissions: ActivitySubmission[];
}): ReactElement {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(800);
  const [active, setActive] = useState<number | null>(null);
  useEffect(() => {
    const node = box.current;
    if (!node || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(260, entry.contentRect.width)));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const top = axisMax(Math.max(0, ...points.flatMap((w) => [w.clicks, w.classMedian ?? 0, w.classP75 ?? 0, w.classMean ?? 0])));
  const step = (width - LEFT - RIGHT) / Math.max(1, points.length);
  const x = (index: number): number => LEFT + step * (index + 0.5);
  const y = (value: number): number => TOP + (HEIGHT - TOP - BOTTOM) * (1 - value / top);
  const path = (points: [number, number][]): string =>
    points.map(([px, py], i) => `${i ? 'L' : 'M'}${px.toFixed(1)} ${py.toFixed(1)}`).join(' ');

  const medians = points.flatMap((w, i): [number, number][] => (w.classMedian === null ? [] : [[x(i), y(w.classMedian)]]));
  const means = points.flatMap((w, i): [number, number][] => (w.classMean == null ? [] : [[x(i), y(w.classMean)]]));
  const banded = points.flatMap((w, i) =>
    w.classP25 === null || w.classP75 === null ? [] : [{ x: x(i), low: y(w.classP25), high: y(w.classP75) }],
  );
  const band =
    banded.length > 1
      ? `${path([...banded.map((p): [number, number] => [p.x, p.high]), ...[...banded].reverse().map((p): [number, number] => [p.x, p.low])])} Z`
      : '';
  const dues = [...new Set(submissions.flatMap((s) => (s.assessmentDay === null ? [] : [s.assessmentDay])))].flatMap((day) => {
    const position = dayPosition(day, points);
    return position === null ? [] : [{ day, at: x(position) }];
  });

  const dueIn = (week: Point): string =>
    submissions
      .filter((s) => s.assessmentDay !== null && s.assessmentDay >= week.fromDay && s.assessmentDay <= week.toDay)
      .map((s) => typeLabel(s.assessmentType))
      .join(', ');

  const pointer = (event: PointerEvent<SVGSVGElement>): void => {
    const offset = event.clientX - event.currentTarget.getBoundingClientRect().left;
    setActive(Math.min(points.length - 1, Math.max(0, Math.floor((offset - LEFT) / step))));
  };
  const key = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') setActive(null);
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const move = event.key === 'ArrowLeft' ? -1 : 1;
    setActive((current) => (current === null ? 0 : Math.min(points.length - 1, Math.max(0, current + move))));
  };
  const shown = active === null ? null : (points[active] ?? null);
  const last = points.length - 1;
  const weekly = unit === 'tuần';
  // Daily points are dense on narrow screens: the line alone, plus the hovered dot.
  const dots = step >= 16;
  const hasMedian = points.some((w) => w.classMedian !== null);
  const hasRange = points.some((w) => w.classP25 !== null && w.classP75 !== null);
  const hasDays = weekly && points.some((w) => w.classDaysActive !== null);
  const hasMean = means.length > 0;
  const columns: { label: string; tip?: string }[] = [
    { label: weekly ? 'Tuần' : 'Ngày' },
    { label: 'Lượt nhấp' },
    ...(hasMedian ? [TYPICAL] : []),
    ...(hasRange ? [USUAL] : []),
    ...(hasMean ? [{ label: 'Trung bình lớp' }] : []),
    ...(weekly ? [{ label: 'Ngày hoạt động' }] : []),
    ...(hasDays ? [TYPICAL_DAYS] : []),
  ];
  const terms = [...(hasMedian ? [TYPICAL] : []), ...(hasRange ? [USUAL] : []), ...(hasDays ? [TYPICAL_DAYS] : [])];

  return (
    <div className={ui.stackTight}>
      <div className={ui.legend}>
        <span>
          <i className={styles.keyStudent} />
          Sinh viên
        </span>
        {medians.length > 0 && (
          <span title={TYPICAL.tip}>
            <i className={styles.keyMedian} />
            {TYPICAL.label}
          </span>
        )}
        {band && (
          <span title={USUAL.tip}>
            <i className={styles.keyBand} />
            {USUAL.label}
          </span>
        )}
        {hasMean && (
          <span>
            <i className={styles.keyMean} />
            Trung bình lớp
          </span>
        )}
        {dues.length > 0 && (
          <span>
            <i className={styles.keyDue} />
            Hạn nộp
          </span>
        )}
        {terms.length > 0 && (
          <InfoTip label="Giải thích số liệu lớp">
            {terms.map((term) => (
              <p key={term.label}>
                <strong>{term.label}:</strong> {term.tip}
              </p>
            ))}
          </InfoTip>
        )}
      </div>
      <div ref={box} className={styles.plot}>
        <svg
          width={width}
          height={HEIGHT}
          role="img"
          tabIndex={0}
          aria-label={`Lượt nhấp theo ${unit} của sinh viên${hasMedian ? ' và sinh viên điển hình' : ''}. Dùng phím mũi tên để xem từng ${unit}.`}
          onPointerMove={pointer}
          onPointerDown={pointer}
          onPointerLeave={() => setActive(null)}
          onKeyDown={key}
          onBlur={() => setActive(null)}
        >
          {[0, 1, 2, 3, 4].map((i) => (
            <g key={i}>
              <line className={styles.grid} x1={LEFT} x2={width - RIGHT} y1={y((top * i) / 4)} y2={y((top * i) / 4)} />
              <text className={styles.tick} x={LEFT - 8} y={y((top * i) / 4) + 4} textAnchor="end">
                {formatNumber((top * i) / 4)}
              </text>
            </g>
          ))}
          {band && <path className={styles.band} d={band} />}
          {dues.map((due) => (
            <g key={due.day} className={styles.due}>
              <line x1={due.at} x2={due.at} y1={TOP - 8} y2={HEIGHT - BOTTOM} />
              <path d={`M${due.at} ${TOP - 14} h10 l-3 4 l3 4 h-10 z`} />
              <title>{`Hạn nộp: ngày ${due.day}`}</title>
            </g>
          ))}
          {shown && active !== null && <line className={styles.cross} x1={x(active)} x2={x(active)} y1={TOP} y2={HEIGHT - BOTTOM} />}
          {medians.length > 0 && <path className={styles.median} d={path(medians)} />}
          {hasMean && <path className={styles.mean} d={path(means)} />}
          <path className={styles.student} d={path(points.map((w, i) => [x(i), y(w.clicks)]))} />
          {points.map(
            (w, i) =>
              (dots || i === active) && (
                <circle key={w.label} className={styles.dot} cx={x(i)} cy={y(w.clicks)} r={i === active ? 6 : 4.5} />
              ),
          )}
          {last >= 0 && (
            <text className={styles.value} x={x(last)} y={y(points[last].clicks) - 10} textAnchor="middle">
              {formatNumber(points[last].clicks)}
            </text>
          )}
          {points.map(
            (w, i) =>
              (weekly || w.fromDay % 7 === 0) && (
                <text key={w.label} className={styles.tick} x={x(i)} y={HEIGHT - 8} textAnchor="middle">
                  {weekly ? (step < 80 && w.fromDay < 0 ? 'Trước' : w.tick) : step * 7 >= 64 ? w.label : w.tick}
                </text>
              ),
          )}
        </svg>
        {shown && active !== null && (
          <div
            className={styles.tooltip}
            role="status"
            style={active < points.length / 2 ? { left: x(active) + 12 } : { right: width - x(active) + 12 }}
          >
            <strong>{shown.label}</strong>
            <span>
              Sinh viên: {formatNumber(shown.clicks)} lượt{shown.daysActive !== null && ` · ${shown.daysActive} ngày`}
            </span>
            {shown.classMedian !== null && (
              <span>
                {TYPICAL.label}: {formatNumber(shown.classMedian)} lượt
                {shown.classDaysActive !== null && ` · ${formatNumber(shown.classDaysActive)} ngày`}
              </span>
            )}
            {shown.classP25 !== null && shown.classP75 !== null && (
              <span>
                {USUAL.label}: {formatNumber(shown.classP25)}–{formatNumber(shown.classP75)} lượt
              </span>
            )}
            {shown.classMean != null && <span>Trung bình lớp: {formatNumber(shown.classMean)} lượt</span>}
            {dueIn(shown) && <span>Hạn nộp: {dueIn(shown)}</span>}
          </div>
        )}
      </div>
      <details className={`${ui.details} ${styles.fallback}`}>
        <summary>Bảng số liệu</summary>
        <Table caption={`Hoạt động theo ${unit}`}>
          <thead>
            <tr>
              {columns.map((c) => (
                <th key={c.label} scope="col" title={c.tip}>
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {points.map((w) => (
              <tr key={w.label}>
                <th scope="row">{w.label}</th>
                <td>{formatNumber(w.clicks)}</td>
                {hasMedian && <td>{optional(w.classMedian)}</td>}
                {hasRange && (
                  <td>{w.classP25 === null || w.classP75 === null ? '—' : `${formatNumber(w.classP25)}–${formatNumber(w.classP75)}`}</td>
                )}
                {hasMean && <td>{optional(w.classMean ?? null)}</td>}
                {weekly && <td>{w.daysActive}</td>}
                {hasDays && <td>{optional(w.classDaysActive)}</td>}
              </tr>
            ))}
          </tbody>
        </Table>
      </details>
    </div>
  );
}

export function ActivityChart({
  activity,
  initial = 'ngày',
  classStats,
}: {
  activity: StudentActivity;
  initial?: 'ngày' | 'tuần';
  classStats?: ClassStatistics;
}): ReactElement {
  const [mode, setMode] = useState(initial);
  // A backend without daily data still gets the weekly view.
  const unit = activity.days.length ? mode : 'tuần';
  const own = unit === 'ngày' ? dayPoints(activity.days) : weekPoints(activity.weeks);
  const points = classStats ? withClassMean(own, classStats.daily) : own;
  return (
    <>
      <div className={styles.toggle} role="group" aria-label="Chọn cách xem">
        {(['ngày', 'tuần'] as const).map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={unit === value}
            disabled={value === 'ngày' && !activity.days.length}
            onClick={() => setMode(value)}
          >
            Theo {value}
          </button>
        ))}
      </div>
      {points.length ? (
        <TrendChart key={unit} points={points} unit={unit} submissions={activity.submissions} />
      ) : (
        <p className={ui.muted}>Chưa có dữ liệu hoạt động.</p>
      )}
    </>
  );
}

/** Student and class median clicks per activity type, on one shared scale. */
export function CategoryBars({ breakdown }: { breakdown: ActivityCategory[] }): ReactElement {
  if (!breakdown.length) return <p className={ui.muted}>Chưa có dữ liệu theo loại hoạt động.</p>;
  const top = Math.max(1, ...breakdown.flatMap((c) => [c.clicks, c.classMedianClicks ?? 0]));
  const bar = (who: string, value: number | null, tone: string): ReactElement => (
    <span className={styles.barLine}>
      <span className={ui.meta}>{who}</span>
      <span className={styles.track} aria-hidden="true">
        {value !== null && <i className={tone} style={{ width: `${(value / top) * 100}%` }} />}
      </span>
      <strong>{optional(value)}</strong>
    </span>
  );
  return (
    <ul className={styles.categories}>
      {breakdown.map((c) => (
        <li key={c.category}>
          <span className={styles.cardLabel}>{activityCategoryLabel(c.category)}</span>
          {bar('Sinh viên', c.clicks, styles.barStudent)}
          {c.classMedianClicks !== null && bar(TYPICAL.label, c.classMedianClicks, styles.barClass)}
        </li>
      ))}
    </ul>
  );
}

/** Course days from day 0 as weeks (four, more once days are streamed); a filled cell is a day with at least one click. */
export function DayCalendar({ days }: { days: ActivityDay[] }): ReactElement {
  if (!days.length) return <p className={ui.muted}>Chưa có dữ liệu theo ngày.</p>;
  const clicks = new Map(days.map((d) => [d.day, d.clicks]));
  const weeks = Array.from({ length: Math.max(4, Math.ceil((Math.max(...clicks.keys()) + 1) / 7)) }, (_, week) => week);
  return (
    <table className={styles.calendar}>
      <caption className="srOnly">Lượt nhấp từng ngày trong {weeks.length} tuần đầu</caption>
      <thead>
        <tr>
          <td />
          {[1, 2, 3, 4, 5, 6, 7].map((n) => (
            <th key={n} scope="col">
              <span className="srOnly">Ngày </span>
              {n}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {weeks.map((week) => (
          <tr key={week}>
            <th scope="row">Tuần {week + 1}</th>
            {[0, 1, 2, 3, 4, 5, 6].map((n) => {
              const count = clicks.get(week * 7 + n);
              return (
                <td
                  key={n}
                  className={count ? styles.on : styles.off}
                  title={count === undefined ? 'Không có dữ liệu' : `${formatNumber(count)} lượt nhấp`}
                >
                  {count ? (
                    formatNumber(count)
                  ) : (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="srOnly">{count === 0 ? 'Không hoạt động' : 'Không có dữ liệu'}</span>
                    </>
                  )}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function AssessmentList({ submissions, cutoffDay }: { submissions: ActivitySubmission[]; cutoffDay: number }): ReactElement {
  if (!submissions.length)
    return (
      <div className={ui.body}>
        <p className={ui.muted}>Chưa có bài đến hạn.</p>
      </div>
    );
  const tone = { missing: ui.danger, late: ui.warn, ontime: ui.ok, submitted: '' };
  const compare = submissions.some((sub) => sub.classMedianScore !== null);
  return (
    <Table caption="Bài đánh giá">
      <thead>
        <tr>
          {['Bài', 'Hạn', 'Nộp', 'Điểm'].map((h) => (
            <th key={h} scope="col">
              {h}
            </th>
          ))}
          {compare && (
            <th scope="col" title={TYPICAL.tip}>
              {TYPICAL.label}
            </th>
          )}
        </tr>
      </thead>
      <tbody>
        {submissions.map((sub, index) => {
          const { state, text } = submissionState(sub, cutoffDay);
          return (
            <tr key={index}>
              <th scope="row">{typeLabel(sub.assessmentType)}</th>
              <td>{sub.assessmentDay === null ? '—' : `Ngày ${sub.assessmentDay}`}</td>
              <td>
                <span className={`${ui.badge} ${tone[state]}`}>{text}</span>
              </td>
              <td>{state === 'missing' ? '—' : optional(sub.score)}</td>
              {compare && <td>{optional(sub.classMedianScore)}</td>}
            </tr>
          );
        })}
      </tbody>
    </Table>
  );
}

export function ActivityInsight({
  activity,
  classStats,
}: {
  activity: StudentActivity;
  classStats?: ClassStatistics | null;
}): ReactElement {
  // Same privacy floor as the other class figures: nothing about very small classes.
  const small = activity.classSize !== null && activity.classSize < 10;
  const stats =
    classStats && classStats.cutoffDay === activity.cutoffDay && classStats.studentCount >= 10 && !small ? classStats : undefined;
  const compare = hasClassData(activity) || stats !== undefined;
  return (
    <>
      {stats && (
        <p className={ui.muted}>
          So sánh với trung bình của {formatNumber(stats.studentCount)} sinh viên trong cùng học phần, kỳ học, đến ngày {stats.cutoffDay}.
          {stats.source === 'mock' && ' Dữ liệu minh họa.'}
        </p>
      )}
      {!compare && (
        <p className={ui.notice} role="note">
          {activity.classSize !== null && activity.classSize < 10 ? SMALL_CLASS : NO_CLASS}
        </p>
      )}
      <StatCards activity={activity} classStats={stats} />
      <Panel title="Hoạt động theo thời gian">
        {activity.weeks.length > 0 && <p className={styles.headline}>{weeklyHeadline(activity.weeks)}</p>}
        <ActivityChart activity={activity} classStats={stats} />
      </Panel>
      <div className={styles.lowerBox}>
        <div className={styles.lower}>
          <Panel title={`${activity.cutoffDay + 1} ngày đầu`}>
            <DayCalendar days={activity.days} />
          </Panel>
          <Panel title="Loại hoạt động">
            <CategoryBars breakdown={activity.activityBreakdown} />
          </Panel>
        </div>
      </div>
      <Panel flush title="Bài đánh giá">
        <AssessmentList submissions={activity.submissions} cutoffDay={activity.cutoffDay} />
      </Panel>
    </>
  );
}
