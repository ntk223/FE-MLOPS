import assert from 'node:assert';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { predictionDisplay } from '../src/features/advisor/prediction-display';
import { StudentLearningOverview } from '../src/components/predictions/StudentLearningOverview';
import { MOCK_STUDENTS } from '../src/mocks/data';
import { RiskBadge } from '../src/components/ui/RiskBadge';

export function runPredictionDisplayTests(): void {
  assert.strictEqual(predictionDisplay('scored', 1).label, 'Nguy cơ cao');
  assert.strictEqual(predictionDisplay('scored', 0).label, 'Nguy cơ thấp');
  assert.strictEqual(predictionDisplay('scored', null).label, 'Chưa xác định mức nguy cơ');
  // A stored label must never override the data/review gates.
  for (const label of [0, 1, null] as const) {
    assert.strictEqual(predictionDisplay('manual_review', label).label, 'Cần cố vấn xem xét');
    assert.strictEqual(predictionDisplay('insufficient_data', label).label, 'Chưa đủ dữ liệu');
    assert.strictEqual(predictionDisplay('no_prediction', label).label, 'Chưa có đánh giá');
  }
  const html = renderToStaticMarkup(createElement(RiskBadge, { status: 'scored', predictedLabel: 1 }));
  assert.match(html, /Nguy cơ cao/);
  assert.doesNotMatch(html, /%|uncertainty|SHAP|\(1\)/);
  const overview = renderToStaticMarkup(
    createElement(StudentLearningOverview, {
      prediction: MOCK_STUDENTS[0],
      loading: false,
      error: false,
      activity: {
        cutoffDay: 27,
        weeks: [],
        daily: [],
        activityBreakdown: [],
        submissions: [{ assessmentType: 'TMA', assessmentDay: 24, submittedDay: 29, score: 99, weight: 10, status: 'submitted' }],
      },
    }),
  );
  assert.match(overview, /1 bài đến hạn chưa được nộp/);
  assert.doesNotMatch(overview, /99\/100 điểm|nộp ngày 29|NaN|undefined/);
}
