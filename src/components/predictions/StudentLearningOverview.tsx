import { useState } from 'react';
import type { StudentActivity, ClassStatistics, ClassMetricKey } from '../../api/client';
import type { StudentPrediction } from '../../contracts/api';
import { compareWithClass } from '../../features/advisor/class-comparison';
import { Card } from '../ui';
import styles from './StudentLearningOverview.module.css';

const number = (value: number | null | undefined) =>
  value == null || !Number.isFinite(value) ? '—' : new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 }).format(value);

export function StudentLearningOverview({
  prediction,
  activity,
  loading,
  error,
  classStats,
  classStatsLoading,
  classStatsError,
}: {
  prediction: StudentPrediction;
  activity: StudentActivity | null;
  loading: boolean;
  error: boolean;
  classStats?: ClassStatistics | null;
  classStatsLoading?: boolean;
  classStatsError?: boolean;
}) {
  const daily = activity?.daily ?? [];
  const [view, setView] = useState<'daily' | 'weekly'>('daily');
  const [selected, setSelected] = useState<string | null>(null);
  const cutoff = activity?.cutoffDay ?? prediction.cutoffDay;
  // A submission after the observation day was still outstanding at that time.
  const submissions =
    activity?.submissions.map((submission) =>
      submission.submittedDay !== null && submission.submittedDay > cutoff
        ? { ...submission, status: 'not_submitted' as const, submittedDay: null, score: null }
        : submission,
    ) ?? [];
  const weeks = activity?.weeks.filter((week) => week.fromDay >= 0) ?? [];
  const activeDays = activity ? weeks.reduce((sum, week) => sum + week.daysActive, 0) : null;
  const early = weeks.filter((w) => w.fromDay < 14).reduce((sum, w) => sum + w.clicks, 0);
  const late = weeks.filter((w) => w.fromDay >= 14).reduce((sum, w) => sum + w.clicks, 0);
  const lastDay = daily.filter((day) => day.clicks > 0 && day.day <= cutoff).at(-1)?.day;
  const quietDays = lastDay === undefined ? null : cutoff - lastDay;
  const total = prediction.features.n_clicks_before_cutoff;
  const score = prediction.features.avg_score_submitted;
  const submitted = prediction.features.n_submitted_before_cutoff;
  const overdue = submissions.filter((s) => s.status === 'not_submitted').length;
  const trend = early > 0 ? Math.round(((late - early) / early) * 100) : null;
  const benchmark =
    classStats?.codeModule === prediction.codeModule &&
    classStats.codePresentation === prediction.codePresentation &&
    classStats.cutoffDay === prediction.cutoffDay &&
    (!activity || activity.cutoffDay === classStats.cutoffDay)
      ? classStats
      : null;
  const comparisons: Array<{ key: ClassMetricKey; value: number | null | undefined; unit: string }> = [
    { key: 'total_clicks', value: total, unit: 'lượt' },
    { key: 'active_days', value: activeDays, unit: 'ngày' },
    { key: 'average_score', value: score, unit: 'điểm' },
    { key: 'submitted_assignments', value: submitted, unit: 'bài' },
    { key: 'clicks_weeks_3_4', value: activity ? late : null, unit: 'lượt trong tuần 3–4' },
    { key: 'days_since_last_activity', value: quietDays, unit: 'ngày' },
  ];
  const cards = [
    { label: 'Lượt tương tác', value: number(total), unit: '', hint: `Tính đến ngày ${cutoff} của học phần`, tone: '' },
    {
      label: 'Ngày có hoạt động',
      value: number(activeDays),
      unit: activeDays === null ? '' : `/${cutoff + 1} ngày`,
      hint: 'Trong thời gian học đã ghi nhận',
      tone: activeDays !== null && activeDays <= 4 ? 'attention' : '',
    },
    {
      label: 'Điểm trung bình',
      value: number(score),
      unit: score == null ? '' : '/100',
      hint: score == null ? 'Chưa có điểm bài nộp' : 'Từ các bài đã nộp có điểm',
      tone: score != null && score < 40 ? 'attention' : '',
    },
    {
      label: 'Bài đã nộp',
      value: number(submitted),
      unit: '',
      hint: activity ? (overdue ? `${overdue} bài đến hạn chưa được nộp` : 'Đã nộp các bài đến hạn') : 'Số bài ghi nhận đến hiện tại',
      tone: overdue ? 'attention' : '',
    },
    {
      label: 'Tương tác: tuần 1–2 → tuần 3–4',
      value: weeks.length ? `${number(early)} → ${number(late)}` : '—',
      unit: '',
      hint:
        trend === null
          ? 'So sánh hai giai đoạn học tập'
          : `${trend < 0 ? 'Giảm' : trend > 0 ? 'Tăng' : 'Không đổi'}${trend === 0 ? '' : ` ${Math.abs(trend)}%`} so với hai tuần đầu`,
      tone: trend !== null && trend < 0 ? 'attention' : '',
    },
    {
      label: 'Ngày từ lần hoạt động cuối',
      value: number(quietDays),
      unit: quietDays === null ? '' : 'ngày',
      hint:
        lastDay === undefined
          ? daily.length
            ? 'Chưa ghi nhận hoạt động'
            : 'Chưa có dữ liệu theo ngày'
          : `Lần cuối: ngày ${lastDay} của học phần`,
      tone: quietDays !== null && quietDays >= 7 ? 'attention' : '',
    },
  ];
  const actualView = daily.length ? view : 'weekly';
  const points =
    actualView === 'daily'
      ? daily.map((d) => ({ from: d.day, to: d.day, value: d.clicks, label: `Ngày ${d.day}: ${number(d.clicks)} lượt tương tác` }))
      : (activity?.weeks.map((w) => ({
          from: w.fromDay,
          to: w.toDay,
          value: w.clicks,
          label: `${w.label}: ${number(w.clicks)} lượt, ${w.daysActive} ngày hoạt động`,
        })) ?? []);
  const classPoints = benchmark
    ? points.map((p) => ({
        day: actualView === 'daily' ? p.from : (p.from + p.to) / 2,
        value: benchmark.daily.filter((d) => d.day >= p.from && d.day <= p.to).reduce((sum, d) => sum + d.meanClicks, 0),
      }))
    : [];
  const minDay = Math.min(0, ...points.map((p) => p.from));
  const x = (day: number) => 55 + ((day - minDay) / Math.max(1, cutoff - minDay)) * 870;
  const ceiling = Math.max(4, Math.ceil(Math.max(0, ...points.map((p) => p.value), ...classPoints.map((p) => p.value)) / 4) * 4);
  const y = (value: number) => 250 - (value / ceiling) * 200;
  const plotted = points.map((p) => ({ ...p, x: x(actualView === 'daily' ? p.from : (p.from + p.to) / 2), y: y(p.value) }));
  const path = plotted.map((p, i) => `${i ? 'L' : 'M'}${p.x},${p.y}`).join(' ');
  const classPath = classPoints.map((p, i) => `${i ? 'L' : 'M'}${x(p.day)},${y(p.value)}`).join(' ');
  const headline =
    quietDays !== null && quietDays >= 7
      ? `${quietDays} ngày chưa ghi nhận hoạt động`
      : lastDay !== undefined
        ? `Hoạt động gần nhất vào ngày ${lastDay}`
        : 'Nhịp học tập qua từng ngày';
  return (
    <section className={styles.overview} aria-label="Tổng quan học tập">
      {classStatsLoading && (
        <p role="status" className={styles.benchmarkNote}>
          Đang tải trung bình lớp…
        </p>
      )}
      {classStatsError && (
        <p role="status" className={styles.benchmarkNote}>
          Chưa tải được số liệu trung bình lớp. Số liệu sinh viên vẫn được hiển thị.
        </p>
      )}
      {benchmark && (
        <p className={styles.benchmarkNote}>
          So sánh với trung bình của {benchmark.studentCount.toLocaleString('vi-VN')} sinh viên trong cùng học phần, kỳ học, đến ngày{' '}
          {benchmark.cutoffDay}.{benchmark.source === 'mock' ? ' Dữ liệu minh họa.' : ''}
        </p>
      )}
      <div className={styles.stats}>
        {cards.map((card, index) => (
          <article className={styles.stat} key={card.label}>
            <h2>{card.label}</h2>
            <p className={styles.value}>
              {card.value}
              <span>{card.unit}</span>
            </p>
            <p className={card.tone === 'attention' ? styles.attention : styles.hint}>{card.hint}</p>
            {benchmark && (
              <div className={styles.comparison}>
                <p>
                  TB lớp:{' '}
                  <strong>
                    {index === 4
                      ? `${number(benchmark.metrics.clicks_weeks_1_2.mean)} → ${number(benchmark.metrics.clicks_weeks_3_4.mean)}`
                      : number(benchmark.metrics[comparisons[index].key].mean)}
                  </strong>
                  {index === 4 ? ' lượt' : ` ${comparisons[index].unit}`}
                </p>
                <p>{compareWithClass(comparisons[index].value, benchmark.metrics[comparisons[index].key], comparisons[index].unit)}</p>
                {benchmark.metrics[comparisons[index].key].missingCount > 0 && (
                  <small>
                    Có dữ liệu: {benchmark.metrics[comparisons[index].key].sampleSize}/{benchmark.studentCount} sinh viên
                  </small>
                )}
              </div>
            )}
          </article>
        ))}
      </div>
      <Card>
        <div className={styles.chartHeader}>
          <div>
            <h2>Hoạt động theo thời gian</h2>
            <p>{headline}</p>
          </div>
          <div className={styles.tabs} role="group" aria-label="Khoảng thời gian biểu đồ">
            <button
              type="button"
              disabled={!daily.length}
              aria-pressed={actualView === 'daily'}
              onClick={() => {
                setView('daily');
                setSelected(null);
              }}
            >
              Theo ngày
            </button>
            <button
              type="button"
              aria-pressed={actualView === 'weekly'}
              onClick={() => {
                setView('weekly');
                setSelected(null);
              }}
            >
              Theo tuần
            </button>
          </div>
        </div>
        {loading ? (
          <p className={styles.empty} role="status">
            Đang tải hoạt động học tập…
          </p>
        ) : error ? (
          <p className={styles.empty} role="status">
            Chưa tải được hoạt động học tập. Bạn có thể tải lại trang để thử lại.
          </p>
        ) : !points.length ? (
          <p className={styles.empty}>Chưa có dữ liệu hoạt động để vẽ biểu đồ.</p>
        ) : (
          <>
            <div className={styles.legend}>
              <span>
                <i />
                Sinh viên
              </span>
              <span>
                <i className={styles.deadlineDot} />
                Hạn nộp bài
              </span>
              {benchmark && (
                <span>
                  <i className={styles.classDot} />
                  Trung bình lớp
                </span>
              )}
              <span className={styles.pointInfo} aria-live="polite">
                {selected ?? 'Chọn một điểm để xem chi tiết'}
              </span>
            </div>
            <div className={styles.chartScroll}>
              <svg
                className={styles.chart}
                viewBox="0 0 960 300"
                role="img"
                aria-label={`Lượt tương tác ${actualView === 'daily' ? 'theo ngày' : 'theo tuần'}, từ ngày ${minDay} đến ngày ${cutoff}`}
              >
                <title>Hoạt động học tập của sinh viên</title>
                <desc>
                  Đường xanh biểu diễn lượt tương tác của sinh viên. Đường dọc màu vàng đánh dấu hạn nộp bài.
                  {benchmark && ' Đường tím nét đứt biểu diễn trung bình lớp.'} Dùng phím Tab hoặc trỏ vào điểm để xem số liệu.
                </desc>
                {[0, 1, 2, 3, 4].map((i) => (
                  <g key={i}>
                    <line x1="55" x2="925" y1={y((ceiling * i) / 4)} y2={y((ceiling * i) / 4)} className={styles.gridLine} />
                    <text x="43" y={y((ceiling * i) / 4) + 4} textAnchor="end">
                      {number((ceiling * i) / 4)}
                    </text>
                  </g>
                ))}
                {submissions
                  .filter((s) => s.assessmentDay !== null && s.assessmentDay >= minDay && s.assessmentDay <= cutoff)
                  .map((s, i) => (
                    <g key={i}>
                      <title>
                        {s.assessmentType} · hạn ngày {s.assessmentDay} · {s.status === 'submitted' ? 'Đã nộp' : 'Chưa nộp'}
                      </title>
                      <line x1={x(s.assessmentDay!)} x2={x(s.assessmentDay!)} y1="38" y2="250" className={styles.deadlineLine} />
                      <path d={`M${x(s.assessmentDay!)},30 v12 m0,-12 h9 l-3,4 3,4 h-9`} className={styles.flag} />
                    </g>
                  ))}
                {plotted.length > 1 && <path d={`${path} L${plotted.at(-1)!.x},250 L${plotted[0].x},250 Z`} className={styles.area} />}
                {benchmark && <path d={classPath} className={styles.classLine} />}
                <path d={path} className={styles.line} />
                {plotted.map((p) => (
                  <circle
                    key={p.from}
                    cx={p.x}
                    cy={p.y}
                    r={actualView === 'daily' ? 3.5 : 5}
                    tabIndex={0}
                    role="img"
                    aria-label={p.label}
                    onFocus={() => setSelected(p.label)}
                    onMouseEnter={() => setSelected(p.label)}
                  >
                    <title>{p.label}</title>
                  </circle>
                ))}
                {[...new Set([minDay, 0, 7, 14, 21, cutoff])]
                  .filter((d) => d >= minDay && d <= cutoff)
                  .map((day) => (
                    <text key={day} x={x(day)} y="280" textAnchor="middle">
                      Ngày {day}
                    </text>
                  ))}
              </svg>
            </div>
            <p className={styles.footnote}>
              Ngày 0 là ngày bắt đầu học phần. Số liệu được ghi nhận đến hết ngày {cutoff}; ngày chưa bắt đầu học phần có thể mang giá trị
              âm.{benchmark && ' Đường tím nét đứt là lượt tương tác trung bình trên mỗi sinh viên, tính cả sinh viên chưa hoạt động.'}
            </p>
          </>
        )}
        {!!submissions.length && (
          <div className={styles.assignments}>
            <h3>Tình hình nộp bài</h3>
            <div className={styles.submissionList}>
              {submissions.map((s, i) => (
                <div key={i}>
                  <span className={`${styles.submissionStatus} ${s.status === 'not_submitted' ? styles.missing : ''}`}>
                    {s.status === 'submitted' ? 'Đã nộp' : 'Chưa nộp'}
                  </span>
                  <strong>
                    {s.assessmentType} · hạn ngày {s.assessmentDay ?? '—'}
                  </strong>
                  <span>
                    {s.score === null ? 'Chưa có điểm' : `${number(s.score)}/100 điểm`}
                    {s.submittedDay !== null ? ` · nộp ngày ${s.submittedDay}` : ''}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </Card>
    </section>
  );
}
