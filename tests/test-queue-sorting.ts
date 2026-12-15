import assert from 'node:assert/strict';
import { MockApiClient } from '../src/mocks/mock-client';

export async function runQueueTests() {
  const client = new MockApiClient();
  const risk = await client.listPredictions({ orderBy: 'risk_score', limit: 100 });
  const scored = risk.items.filter((row) => row.status === 'scored');
  assert.deepEqual(risk.items.slice(0, scored.length), scored);
  for (const orderBy of ['uncertainty', 'scored_at'] as const) {
    const page = await client.listPredictions({ orderBy, limit: 100 });
    const values = page.items.map((row) =>
      orderBy === 'uncertainty' ? (row.uncertainty ?? -Infinity) : row.scoredAt ? Date.parse(row.scoredAt) : -Infinity,
    );
    assert.deepEqual(
      values,
      [...values].sort((a, b) => b - a),
    );
    const nextPage = await client.listPredictions({ orderBy, limit: 5, offset: 5 });
    assert.deepEqual(nextPage.items, page.items.slice(5, 10));
  }
  console.log('Queue sorting: risk tiers, uncertainty/date ordering and pagination pass.');
}
