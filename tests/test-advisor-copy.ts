import assert from 'node:assert';
import { featureLabel, riskBand, confidenceLabel, nextStepFor, signalSentence, studentIdLabel, moduleLabel, formatPercent, formatDateTime, findForbiddenUiTerms } from '../src/content/advisor-copy';

export function runAdvisorCopyTests(): void {
  const ids = ['score__avg_score_submitted', 'ordinal__highest_education', 'imd__imd_band', 'nominal__module_presentation_GGG-2013J', 'studied_credits', 'n_clicks_before_cutoff', 'click_trend_w3_w4', 'n_submitted_before_cutoff', 'num_of_prev_attempts'];
  const output: string[] = [];
  for (const id of ids) {
    const feature = featureLabel(id);
    assert.ok(feature.label && feature.explanation, id);
    assert.notStrictEqual(feature.label, id);
    assert.ok(!feature.label.includes('__'));
    output.push(feature.label, feature.explanation, signalSentence(id, 'increases_risk', 65), signalSentence(id, 'decreases_risk', null));
  }
  assert.strictEqual(featureLabel('score__avg_score_submitted').label, 'Điểm trung bình các bài đã nộp');
  assert.ok(!featureLabel('unknown__new_feature').label.includes('__'));
  assert.strictEqual(riskBand(0.6, 0.6)?.level, 'cao');
  assert.strictEqual(riskBand(null, 0.6), null);
  assert.strictEqual(riskBand(0.5, undefined), null);
  assert.strictEqual(riskBand(1.5, 0.6), null);
  assert.strictEqual(confidenceLabel(null), null);
  assert.strictEqual(riskBand(0.3, 0.6)?.level, 'trung_binh');
  assert.strictEqual(riskBand(0.29, 0.6)?.level, 'thap');
  assert.strictEqual(confidenceLabel(0.2), 'Cao');
  assert.strictEqual(confidenceLabel(0.4), 'Trung bình');
  assert.strictEqual(confidenceLabel(0.7), 'Thấp');
  for (const score of [0.1, 0.4, 0.8]) {
    const band = riskBand(score, 0.6);
    assert.ok(band);
    output.push(band.label, band.sentence);
    for (const status of ['scored', 'manual_review', 'insufficient_data', 'no_prediction'] as const) output.push(nextStepFor(status, band.level));
  }
  output.push(studentIdLabel('123'), moduleLabel('DDD', '2013B'), formatPercent(0.65), formatDateTime(null));
  assert.strictEqual(studentIdLabel('123'), 'Mã sinh viên 123');
  assert.strictEqual(moduleLabel('DDD', '2013B'), 'Học phần DDD · Khóa 2013B');
  assert.strictEqual(formatPercent(null), '—');
  assert.strictEqual(formatPercent(0.65), '65%');
  assert.strictEqual(formatDateTime('bad'), '—');
  assert.ok(findForbiddenUiTerms('SHAP và giả danh').length === 2);
  for (const text of output) assert.deepStrictEqual(findForbiddenUiTerms(text), [], text);
}
