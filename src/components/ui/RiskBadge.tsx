import type { StudentPrediction } from '../../contracts/api';
import { predictionDisplay } from '../../features/advisor/prediction-display';
import styles from './ui.module.css';

export function RiskBadge({ status, predictedLabel }: Pick<StudentPrediction, 'status' | 'predictedLabel'>) {
  const display = predictionDisplay(status, predictedLabel);
  return (
    <span className={`${styles.riskBadge} ${styles[`riskBadge_${display.tone}`]}`}>
      <i aria-hidden="true" />
      {display.label}
    </span>
  );
}
