import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { apiClient } from '../api';
import type { StudentPrediction } from '../contracts/api';
import { AdvisorDashboardInsights } from '../components/advisor/AdvisorDashboardInsights';
import { RiskBadge } from '../components/ui/RiskBadge';
import { Button } from '../components/ui';
import styles from './AdvisorOverviewPage.module.css';

/** Where an overview drill-down goes: the profile queue, which applies these filters. */
export function overviewTarget(filter: { status?: string; module?: string }): string {
  const query = new URLSearchParams();
  if (filter.status) query.set('status', filter.status);
  if (filter.module) query.set('module', filter.module);
  return `/profiles?${query.toString()}`;
}

export function AdvisorOverviewPage() {
  const navigate = useNavigate();
  const [reloadToken, setReloadToken] = useState(0);
  const [rows, setRows] = useState<StudentPrediction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(false);
    apiClient
      .listPredictions({ status: 'scored', orderBy: 'risk_score', limit: 5 })
      .then((page) => {
        if (!cancelled) {
          setRows(page.items);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setRows([]);
          setError(true);
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [reloadToken]);

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <p className={styles.eyebrow}>Đồng hành cùng sinh viên</p>
          <h1>Tổng quan học tập</h1>
          <p>Nắm tình hình chung và tìm hồ sơ cần dành thời gian xem xét.</p>
        </div>
        <Button variant="secondary" onClick={() => setReloadToken((token) => token + 1)}>
          Làm mới
        </Button>
      </header>
      <AdvisorDashboardInsights
        reloadToken={reloadToken}
        onReload={() => setReloadToken((token) => token + 1)}
        onSelectStatus={(status) => navigate(overviewTarget({ status }))}
        onSelectModule={(moduleCode) => navigate(overviewTarget({ module: moduleCode }))}
      />
      <div className={styles.bottomGrid}>
        <section className={styles.card} aria-labelledby="priority-heading">
          <div className={styles.cardHeader}>
            <div>
              <h2 id="priority-heading">Hồ sơ nên xem trước</h2>
              <p>Tối đa 5 hồ sơ đã có đánh giá, xếp theo mức độ cần quan tâm.</p>
            </div>
            <Link to="/profiles?status=scored">Xem danh sách →</Link>
          </div>
          {loading ? (
            <p role="status" className={styles.empty}>
              Đang tải hồ sơ…
            </p>
          ) : error ? (
            <div className={styles.empty} role="status">
              Chưa tải được hồ sơ.{' '}
              <button type="button" onClick={() => setReloadToken((token) => token + 1)}>
                Thử lại
              </button>
            </div>
          ) : rows.length === 0 ? (
            <p className={styles.empty}>Chưa có hồ sơ đã được đánh giá.</p>
          ) : (
            <ol className={styles.profiles}>
              {rows.map((student, index) => (
                <li key={`${student.codeModule}/${student.codePresentation}/${student.studentKey}`}>
                  <span className={styles.rank}>{index + 1}</span>
                  <div className={styles.profileIdentity}>
                    <Link
                      to={`/predictions/${encodeURIComponent(student.codeModule)}/${encodeURIComponent(student.codePresentation)}/${encodeURIComponent(student.studentKey)}`}
                    >
                      {student.studentKey}
                    </Link>
                    <span>
                      {student.codeModule} · {student.codePresentation}
                    </span>
                  </div>
                  <RiskBadge status={student.status} predictedLabel={student.predictedLabel} />
                </li>
              ))}
            </ol>
          )}
        </section>
        <section className={`${styles.card} ${styles.guide}`} aria-labelledby="guide-heading">
          <p className={styles.eyebrow}>Từ dữ liệu đến đồng hành</p>
          <h2 id="guide-heading">Bắt đầu từ một cuộc trao đổi</h2>
          <ol>
            <li>
              <span>01</span>
              <div>
                <strong>Xem hoạt động học tập</strong>
                <p>Đối chiếu tương tác, bài nộp và mặt bằng lớp.</p>
              </div>
            </li>
            <li>
              <span>02</span>
              <div>
                <strong>Lắng nghe và xác minh</strong>
                <p>Trao đổi để hiểu những khó khăn thực tế.</p>
              </div>
            </li>
            <li>
              <span>03</span>
              <div>
                <strong>Ghi nhận và theo dõi</strong>
                <p>Lưu hành động, ghi chú và tiến trình trong sổ hỗ trợ.</p>
              </div>
            </li>
          </ol>
          <p className={styles.note}>Kết quả đánh giá giúp định hướng xem xét. Cố vấn lựa chọn hướng hỗ trợ sau khi đối chiếu thông tin.</p>
        </section>
      </div>
    </div>
  );
}
