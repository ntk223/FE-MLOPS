import { useEffect, useState } from 'react';
import { apiClient } from '../../api';
import type { QueueStats } from '../../api/client';
import type { PredictionStatus } from '../../contracts/api';
import { DASHBOARD_MODULES, dashboardRing, dashboardSegments } from '../../features/advisor/dashboard-summary';
import { Button } from '../ui';
import styles from './AdvisorDashboardInsights.module.css';

interface Props {
  moduleCode?: string;
  presentationCode?: string;
  reloadToken: number;
  onReload: () => void;
  onSelectStatus: (status: PredictionStatus) => void;
  onSelectModule: (moduleCode: string) => void;
}

interface ModuleSummary {
  code: string;
  stats: QueueStats;
}
const number = (value: number) => value.toLocaleString('vi-VN');

export function AdvisorDashboardInsights({
  moduleCode = '',
  presentationCode = '',
  reloadToken,
  onReload,
  onSelectStatus,
  onSelectModule,
}: Props) {
  const [stats, setStats] = useState<QueueStats | null>(null);
  const [modules, setModules] = useState<ModuleSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [missingModules, setMissingModules] = useState(0);
  const [modulesLoading, setModulesLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(false);
    setStats(null);
    setModules([]);
    setMissingModules(0);
    setModulesLoading(true);
    const scope = { codeModule: moduleCode || undefined, codePresentation: presentationCode || undefined };
    // One scoped aggregate when a module is selected; otherwise seven module aggregates.
    const main = apiClient.getQueueStats(scope);
    main
      .then((value) => {
        if (!cancelled) {
          setStats(value);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError(true);
          setLoading(false);
        }
      });
    const codes = moduleCode ? [moduleCode] : [...DASHBOARD_MODULES];
    const requests = moduleCode ? [main] : codes.map((codeModule) => apiClient.getQueueStats({ ...scope, codeModule }));
    Promise.allSettled(requests).then((results) => {
      if (cancelled) return;
      setModulesLoading(false);
      setMissingModules(results.filter((result) => result.status === 'rejected').length);
      setModules(
        results
          .flatMap((result, index) => (result.status === 'fulfilled' ? [{ code: codes[index], stats: result.value }] : []))
          .sort((a, b) => b.stats.aboveThreshold - a.stats.aboveThreshold || a.code.localeCompare(b.code)),
      );
    });
    return () => {
      cancelled = true;
    };
  }, [moduleCode, presentationCode, reloadToken]);

  if (error)
    return (
      <div className={styles.loadError} role="status">
        <span>Chưa tải được tổng quan. Bạn vẫn có thể xem danh sách hồ sơ bên dưới.</span>
        <Button variant="secondary" onClick={onReload}>
          Tải lại tổng quan
        </Button>
      </div>
    );

  const segments = stats ? dashboardSegments(stats) : [];
  const scale = Math.max(1, ...modules.map((row) => row.stats.flaggedTotal));
  const scopeLabel = `${moduleCode ? `Học phần ${moduleCode}` : 'Tất cả học phần'} · ${presentationCode ? `Kỳ ${presentationCode}` : 'Tất cả kỳ học'}`;
  const cards = [
    { label: 'Hồ sơ đang theo dõi', value: stats?.flaggedTotal, note: 'Trong phạm vi đã chọn', tone: 'total', icon: '◎' },
    { label: 'Cần quan tâm', value: stats?.aboveThreshold, note: 'Đã có đánh giá, cần ưu tiên đối chiếu', tone: 'attention', icon: '↗' },
    { label: 'Chờ cố vấn xem xét', value: stats?.manualReview, note: 'Cần xác minh trước khi kết luận', tone: 'review', icon: '◷' },
    { label: 'Cần bổ sung dữ liệu', value: stats?.insufficientData, note: 'Chưa đủ thông tin để đánh giá', tone: 'data', icon: '▤' },
  ];

  return (
    <section className={styles.insights} aria-label="Tổng quan hồ sơ học tập" aria-busy={loading}>
      <p className={styles.scope}>
        {scopeLabel}
        <span>{import.meta.env.VITE_USE_MOCK === 'true' ? 'Dữ liệu minh họa · ' : ''}Tổng hợp toàn bộ hồ sơ, trước khi lọc trạng thái</span>
      </p>
      <div className={styles.cards}>
        {cards.map((card) => (
          <div key={card.tone} className={`${styles.statCard} ${styles[card.tone]}`}>
            <div className={styles.statTop}>
              <span>{card.label}</span>
              <i aria-hidden="true">{card.icon}</i>
            </div>
            <strong>{loading || card.value === undefined ? '—' : number(card.value)}</strong>
            <p>{loading ? 'Đang tải dữ liệu…' : card.note}</p>
          </div>
        ))}
      </div>
      <div className={styles.charts}>
        <section className={styles.chartCard} aria-labelledby="module-chart-heading">
          <div className={styles.chartHeader}>
            <div>
              <h2 id="module-chart-heading">Hồ sơ theo học phần</h2>
              <p>Chọn học phần để thu gọn danh sách.</p>
            </div>
            <span className={styles.unit}>Số hồ sơ</span>
          </div>
          <div className={styles.barLegend}>
            <span>
              <i className={styles.attentionDot} />
              Cần quan tâm
            </span>
            <span>
              <i className={styles.otherDot} />
              Các hồ sơ khác
            </span>
          </div>
          <div className={styles.moduleRows}>
            {modules.map(({ code, stats: item }) => (
              <button
                key={code}
                type="button"
                className={styles.moduleRow}
                onClick={() => onSelectModule(code)}
                aria-label={`Học phần ${code}: ${number(item.aboveThreshold)} hồ sơ cần quan tâm trên ${number(item.flaggedTotal)} hồ sơ. Xem danh sách.`}
              >
                <span className={styles.moduleCode}>{code}</span>
                <span className={styles.barTrack} aria-hidden="true">
                  <span className={styles.barTotal} style={{ width: `${(item.flaggedTotal / scale) * 100}%` }}>
                    <span
                      className={styles.barAttention}
                      style={{ width: `${item.flaggedTotal ? (item.aboveThreshold / item.flaggedTotal) * 100 : 0}%` }}
                    />
                  </span>
                </span>
                <span className={styles.barValue}>
                  <strong>{number(item.aboveThreshold)}</strong>
                  <span> / {number(item.flaggedTotal)}</span>
                </span>
              </button>
            ))}
            {modulesLoading && (
              <p className={styles.placeholder} role="status">
                Đang tải số liệu học phần…
              </p>
            )}
            {missingModules > 0 && (
              <div className={styles.chartNotice} role="status">
                Chưa tải được {missingModules} học phần.{' '}
                <button type="button" onClick={onReload}>
                  Thử lại
                </button>
              </div>
            )}
          </div>
          <p className={styles.chartFootnote}>Số đậm là hồ sơ cần quan tâm; số sau là tổng hồ sơ của học phần.</p>
        </section>
        <section className={styles.chartCard} aria-labelledby="status-chart-heading">
          <div className={styles.chartHeader}>
            <div>
              <h2 id="status-chart-heading">Tình trạng hồ sơ</h2>
              <p>Chọn một nhóm để xem danh sách.</p>
            </div>
          </div>
          <div className={styles.distribution}>
            <div
              className={styles.ring}
              style={{ background: dashboardRing(segments) }}
              role="img"
              aria-label={
                loading ? 'Đang tải tình trạng hồ sơ' : segments.map((segment) => `${segment.label}: ${number(segment.count)}`).join('; ')
              }
            >
              <div>
                <strong>{loading || !stats ? '—' : number(stats.flaggedTotal)}</strong>
                <span>hồ sơ</span>
              </div>
            </div>
            <div className={styles.statusLegend}>
              {segments.map((segment) => (
                <button
                  key={segment.status}
                  type="button"
                  onClick={() => onSelectStatus(segment.status)}
                  aria-label={`${segment.label}: ${number(segment.count)} hồ sơ. Xem danh sách.`}
                >
                  <i style={{ background: segment.color }} aria-hidden="true" />
                  <span>{segment.label}</span>
                  <strong>{number(segment.count)}</strong>
                  <span aria-hidden="true">›</span>
                </button>
              ))}
            </div>
          </div>
          {!loading && stats?.flaggedTotal === 0 && <p className={styles.chartFootnote}>Chưa có hồ sơ trong học phần và kỳ học đã chọn.</p>}
        </section>
      </div>
    </section>
  );
}
