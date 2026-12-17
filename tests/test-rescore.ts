import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MockApiClient } from '../src/mocks/mock-client';
import { LearnGuardApiClient } from '../src/api/client';
import { PredictionRefresh, rescoreError, scoreText } from '../src/components/predictions/PredictionRefresh';
import { createRequestGate } from '../src/features/advisor/request-gate';

export async function runRescoreTests() {
  // Only the newest request may apply; cancel (unmount or another student) drops the answer.
  const gate = createRequestGate();
  const older = gate.begin();
  const newer = gate.begin();
  assert.equal(older(), false);
  assert.equal(newer(), true);
  gate.cancel();
  assert.equal(newer(), false);
  const mock = new MockApiClient();
  const before = (await mock.listPredictions({ limit: 1 })).items[0];
  const a = await mock.previewPrediction(before);
  const b = await mock.previewPrediction(before);
  assert.equal(a.demo, true);
  assert.equal((await mock.getPrediction(before)).runId, before.runId, 'preview cannot write');
  assert.equal(a.before.riskScore, a.after.riskScore, 'demo does not invent an ML score');
  const saved = await mock.confirmPrediction(before, a.requestId);
  assert.equal(saved.state, 'confirmed');
  assert.equal((await mock.getPrediction(before)).runId, saved.after.runId);
  await mock.confirmPrediction(before, a.requestId);
  assert.equal((await mock.predictionHistory(before)).length, 1, 'confirmation is idempotent');
  await assert.rejects(mock.confirmPrediction(before, b.requestId), (error: { message: string }) =>
    /prediction_changed/.test(error.message),
  );
  assert.equal(scoreText({ ...before, status: 'insufficient_data' }), 'Chưa đủ dữ liệu để hiển thị điểm');
  assert.match(rescoreError({ message: 'rescore_not_configured' }), /quản trị viên/);
  assert.match(rescoreError({ message: 'prediction_changed_refresh_preview' }), /tính lại/);
  const html = renderToStaticMarkup(createElement(PredictionRefresh, { prediction: before, onUpdated: () => {} }));
  assert.match(html, /Tính lại qua ML/);
  assert.match(html, /Lịch sử cập nhật/);

  const original = globalThis.fetch;
  const calls: Array<{ url: string; method?: string }> = [];
  const rawPrediction = {
    code_module: before.codeModule,
    code_presentation: before.codePresentation,
    student_key: before.studentKey,
    split: before.split,
    risk_score: 0.8,
    predicted_label: 1,
    threshold: 0.5,
    uncertainty: 0.4,
    status: 'scored',
    review_reason: null,
    model_version: 'm',
    snapshot_version: 's',
    cutoff_day: 27,
    top_signals_json: '[{"feature_name":"clicks","contribution":1,"direction":"increases_risk"}]',
    features_json: '{"n_clicks_before_cutoff":10}',
    run_id: 'r',
    scored_at: '2026-12-04T00:00:00Z',
  };
  const raw = {
    request_id: 'id',
    state: 'preview',
    actor_id: 1,
    created_at: 'now',
    confirmed_at: null,
    before: rawPrediction,
    after: rawPrediction,
  };
  try {
    globalThis.fetch = (async (url, init) => {
      calls.push({ url: String(url), method: init?.method });
      return new Response(JSON.stringify(String(url).endsWith('/rescores') ? [raw] : raw), { status: 200 });
    }) as typeof fetch;
    const client = new LearnGuardApiClient('http://api.test');
    const preview = await client.previewPrediction(before);
    assert.equal(preview.after.riskScore, 0.8);
    assert.equal(preview.after.features.n_clicks_before_cutoff, 10);
    assert.equal(preview.after.topSignals[0].featureName, 'clicks');
    await client.confirmPrediction(before, 'id');
    assert.equal((await client.predictionHistory(before)).length, 1);
    assert.equal(calls[0].method, 'POST');
    assert.ok(calls[1].url.endsWith('/rescore/id/confirm'));
  } finally {
    globalThis.fetch = original;
  }
  console.log('Prediction refresh: preview, confirmation, concurrency, history and API mapping pass.');
}
