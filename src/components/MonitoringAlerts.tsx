/** Admin: current monitoring alerts. Severity is an icon plus words, never colour alone. */
import { reportsApi } from '../features/reports/api';
import type { AlertSeverity, MonitoringAlerts } from '../features/reports/api';
import { dateTime } from '../features/reports/format';
import { useLoad } from '../features/reports/use-load';
import type { Loaded } from '../features/reports/use-load';
import { LoadError } from './ui/LoadError';
import { Icon } from './ui/Icon';
import type { IconName } from './ui/Icon';
import { Panel } from './ui';
import styles from './ui/ui.module.css';

const SEVERITY: Record<AlertSeverity, { text: string; icon: IconName; tone: string }> = {
  critical: { text: 'Nghiêm trọng', icon: 'close', tone: 'danger' },
  warn: { text: 'Cảnh báo', icon: 'warning', tone: 'warn' },
  info: { text: 'Thông tin', icon: 'info', tone: 'info' },
};

export function AlertsView({ data, error, retry }: Loaded<MonitoringAlerts>) {
  return (
    <Panel title="Cảnh báo giám sát">
      {error ? (
        <LoadError error={error} message="Không thể tải cảnh báo giám sát." onRetry={retry} />
      ) : !data ? (
        <p className={styles.loading} role="status">
          Đang tải cảnh báo…
        </p>
      ) : !data.alerts.length ? (
        <p className={styles.muted}>Không có cảnh báo nào.</p>
      ) : (
        <>
          <p className={styles.meta}>
            {data.counts.critical} nghiêm trọng · {data.counts.warn} cảnh báo · {data.counts.info} thông tin · đánh giá lúc{' '}
            {dateTime(data.generated_at)}
          </p>
          <ul className={styles.plainList}>
            {data.alerts.map((alert) => {
              const severity = SEVERITY[alert.severity] ?? SEVERITY.warn;
              return (
                <li key={alert.code} className={styles.stackTight}>
                  <span className={styles.inline}>
                    <span className={`${styles.badge} ${styles[severity.tone]}`}>
                      <Icon name={severity.icon} size={14} />
                      {severity.text}
                    </span>
                    <strong>{alert.title}</strong>
                  </span>
                  <span>{alert.detail}</span>
                  <span className={styles.meta}>Từ {dateTime(alert.since)}</span>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </Panel>
  );
}

export function MonitoringAlertsPanel() {
  const alerts = useLoad(reportsApi.monitoringAlerts, 'monitoring-alerts');
  return <AlertsView {...alerts} />;
}
