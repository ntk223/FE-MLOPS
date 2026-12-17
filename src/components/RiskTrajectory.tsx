import { useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import { changeText, plotPoints, pollTrajectory, weekOfDay } from '../features/advisor/trajectory';
import type { PlotPoint, Trajectory } from '../features/advisor/trajectory';
import { workApi } from '../features/advisor/work-api';
import type { Ref } from '../features/advisor/work-api';
import { LevelBadge } from './ui/LevelBadge';
import { LoadError } from './ui/LoadError';
import { Panel } from './ui/Panel';
import ui from './ui/ui.module.css';

const WIDTH = 640;
const HEIGHT = 200;
const LEFT = 84;
const RIGHT = 16;
const TOP = 12;
const BOTTOM = 28;
const WEEK_ENDS = [13, 27, 41, 55];

/** Line of results by course day. Advisors see three levels, admins the score and each day's threshold. */
function Chart({ points, label }: { points: PlotPoint[]; label: string }): ReactElement {
  const byLevel = points[0].level !== null;
  const first = Math.min(WEEK_ENDS[0], points[0].day);
  const last = Math.max(WEEK_ENDS[WEEK_ENDS.length - 1], points[points.length - 1].day);
  const x = (day: number): number => LEFT + ((day - first) / (last - first)) * (WIDTH - LEFT - RIGHT);
  const y = (value: number): number => TOP + (1 - value) * (HEIGHT - TOP - BOTTOM);
  const ticks: Array<[number, string]> = byLevel
    ? [
        [0, 'Thấp'],
        [0.5, 'Trung bình'],
        [1, 'Cao'],
      ]
    : [
        [0, '0%'],
        [0.5, '50%'],
        [1, '100%'],
      ];
  const thresholds = points.filter((p) => p.threshold !== null);
  return (
    <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} width="100%" role="img" aria-label={label}>
      {ticks.map(([value, text]) => (
        <g key={text}>
          <line x1={LEFT} x2={WIDTH - RIGHT} y1={y(value)} y2={y(value)} stroke="var(--color-border)" />
          <text x={LEFT - 8} y={y(value) + 4} textAnchor="end" fontSize="12" fill="var(--color-text-muted)">
            {text}
          </text>
        </g>
      ))}
      {WEEK_ENDS.map((day) => (
        <text key={day} x={x(day)} y={HEIGHT - 8} textAnchor="middle" fontSize="12" fill="var(--color-text-muted)">
          Tuần {weekOfDay(day)}
        </text>
      ))}
      {thresholds.length > 0 && (
        <polyline
          points={thresholds.map((p) => `${x(p.day)},${y(p.threshold ?? 0)}`).join(' ')}
          fill="none"
          stroke="var(--color-danger)"
          strokeDasharray="4 4"
        />
      )}
      <polyline points={points.map((p) => `${x(p.day)},${y(p.y)}`).join(' ')} fill="none" stroke="var(--color-primary)" strokeWidth="2" />
      {points.map((p, index) => (
        <circle key={p.day} cx={x(p.day)} cy={y(p.y)} r={index === points.length - 1 ? 5 : 3} fill="var(--color-primary)">
          <title>{pointTitle(p)}</title>
        </circle>
      ))}
    </svg>
  );
}

const thresholdText = (value: number | null): string => (value === null ? '' : ` · ngưỡng ${Math.round(value * 100)}%`);
const pointTitle = (p: PlotPoint): string => `Ngày ${p.day} (tuần ${p.week}): ${p.text}${thresholdText(p.threshold)}`;

function Latest({ points }: { points: PlotPoint[] }): ReactElement {
  const latest = points[points.length - 1];
  return (
    <div className={ui.stackTight}>
      <dl className={ui.definitions}>
        <div>
          <dt>{latest.level === null ? 'Điểm mới nhất' : 'Mức mới nhất'}</dt>
          <dd>
            {latest.level === null ? <strong>{latest.text}</strong> : <LevelBadge level={latest.level} />}
            <span className={ui.meta}>
              {' '}
              Ngày {latest.day} (tuần {latest.week}){thresholdText(latest.threshold)}
            </span>
          </dd>
        </div>
        <div>
          <dt>Thay đổi</dt>
          <dd>{changeText(points)}</dd>
        </div>
        <div>
          <dt>Cập nhật lúc</dt>
          <dd>{latest.scored_at ? new Date(latest.scored_at).toLocaleString('vi-VN') : '—'}</dd>
        </div>
      </dl>
      <Chart points={points} label={`Diễn biến theo ngày, ${points.length} điểm. ${pointTitle(latest)}`} />
      {latest.threshold !== null && <p className={ui.meta}>Đường nét đứt: ngưỡng của từng ngày.</p>}
      <details className={ui.details}>
        <summary>Xem từng điểm ({points.length})</summary>
        <ul className={ui.plainList}>
          {[...points].reverse().map((p) => (
            <li key={p.day}>{pointTitle(p)}</li>
          ))}
        </ul>
      </details>
    </div>
  );
}

export function TrajectoryView({ data, error, onRetry }: { data: Trajectory | null; error: unknown; onRetry: () => void }): ReactElement {
  const points = data ? plotPoints(data.points) : [];
  return (
    <Panel title="Diễn biến mức nguy cơ theo ngày">
      {error ? <LoadError error={error} message="Không thể tải diễn biến nguy cơ." onRetry={onRetry} /> : null}
      {!data ? (
        !error && (
          <p className={ui.loading} role="status">
            Đang tải diễn biến nguy cơ…
          </p>
        )
      ) : points.length === 0 ? (
        <p className={ui.muted}>Chưa có kết quả đánh giá. Kết quả mới sẽ tự hiển thị tại đây.</p>
      ) : (
        <Latest points={points} />
      )}
    </Panel>
  );
}

/** Give it a `key` per student so one student's points never show under another. */
export function RiskTrajectory({ student }: { student: Ref }): ReactElement {
  const [data, setData] = useState<Trajectory | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);
  const { code_module, code_presentation, student_key } = student;
  useEffect(
    () =>
      pollTrajectory(
        () => workApi.trajectory({ code_module, code_presentation, student_key }),
        (next) => {
          setData(next);
          setError(null);
        },
        setError,
      ),
    [code_module, code_presentation, student_key, attempt],
  );
  return <TrajectoryView data={data} error={error} onRetry={() => setAttempt((value) => value + 1)} />;
}
