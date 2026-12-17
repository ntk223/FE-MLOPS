import assert from 'node:assert';
import { predictionDisplay } from '../src/features/advisor/prediction-display';

export function runPredictionDisplayTests(): void {
  for (const status of ['insufficient_data', 'no_prediction'] as const) {
    const display = predictionDisplay(status, 1);
    assert.strictEqual(display.showScore, false);
    assert.strictEqual(display.showUncertainty, false);
    assert.strictEqual(display.label, '—');
    assert.ok(display.note);
  }
  assert.deepStrictEqual(predictionDisplay('manual_review', 0), {
    showScore: true,
    showUncertainty: true,
    scoreLabel: 'Điểm tham khảo',
    label: 'Tạm thời: Bình thường (0), cần cố vấn xem xét',
    note: null,
  });
  assert.strictEqual(predictionDisplay('manual_review', 1).label, 'Tạm thời: Nguy cơ (1), cần cố vấn xem xét');
  assert.strictEqual(predictionDisplay('manual_review', null).label, '— (chưa gán nhãn)');
  assert.deepStrictEqual(predictionDisplay('scored', 1), {
    showScore: true,
    showUncertainty: true,
    scoreLabel: 'Điểm',
    label: 'Nguy cơ (1)',
    note: null,
  });
  assert.strictEqual(predictionDisplay('scored', 0).label, 'Bình thường (0)');
  assert.strictEqual(predictionDisplay('scored', null).label, '— (chưa gán nhãn)');
}
