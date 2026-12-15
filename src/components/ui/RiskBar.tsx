import type { ReactElement } from 'react';
import styles from './ui.module.css';

export interface RiskBarProps {
  /** Predicted risk score in [0, 1], or null when unavailable. Admin screens only. */
  riskScore: number | null;
  /** Decision threshold in [0, 1] shown as a vertical marker. */
  threshold: number | null;
  /** Model uncertainty in [0, 1], displayed as a secondary label. */
  uncertainty: number | null;
  scoreLabel?: string;
}

/** Below the threshold by less than this counts as "approaching". */
const APPROACH_BAND = 0.15;

function resolveTone(score: number, threshold: number | null): string {
  const line = threshold ?? 0.6;
  if (score >= line) return styles.riskHigh;
  return threshold !== null && score >= threshold - APPROACH_BAND ? styles.riskNear : styles.riskLow;
}

function formatPercent(value: number | null): string {
  return value === null ? '—' : `${Math.round(value * 100)}%`;
}

export function RiskBar({ riskScore, threshold, uncertainty, scoreLabel = 'Điểm' }: RiskBarProps): ReactElement {
  if (riskScore === null) return <span className={styles.meta}>Không có điểm</span>;
  const clamped = Math.min(1, Math.max(0, riskScore));
  return (
    <div className={styles.risk}>
      <div
        className={styles.riskTrack}
        role="img"
        aria-label={`Điểm nguy cơ ${formatPercent(riskScore)}, ngưỡng ${formatPercent(threshold)}`}
      >
        <div className={`${styles.riskFill} ${resolveTone(clamped, threshold)}`} style={{ width: `${clamped * 100}%` }} />
        {threshold !== null ? (
          <div className={styles.riskMark} style={{ left: `calc(${Math.min(1, Math.max(0, threshold)) * 100}% - 1px)` }} />
        ) : null}
      </div>
      <span className={styles.meta}>
        {scoreLabel} <strong>{formatPercent(riskScore)}</strong>
        {uncertainty !== null ? ` · bất định ${formatPercent(uncertainty)}` : ''}
      </span>
    </div>
  );
}
