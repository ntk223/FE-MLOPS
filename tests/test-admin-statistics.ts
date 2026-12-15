import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { LearnGuardApiClient } from '../src/api/client';
import { AdminStatisticsCharts } from '../src/components/admin/AdminStatisticsCharts';
import { AdminStatisticsCards } from '../src/components/admin/AdminStatisticsPanel';

export async function runAdminStatisticsTests() {
  const original = globalThis.fetch;
  const raw = {
    llm_daily: {
      days: 7,
      timezone: 'Asia/Ho_Chi_Minh',
      start_date: '2026-12-04',
      end_date: '2026-12-10',
      items: Array.from({ length: 7 }, (_, i) => ({
        date: `2026-12-${String(4 + i).padStart(2, '0')}`,
        total_calls: i === 6 ? 5 : 0,
        successful_calls: i === 6 ? 3 : 0,
        validation_failed_calls: i === 6 ? 1 : 0,
        api_error_calls: i === 6 ? 1 : 0,
      })),
    },
    scope: 'all_time',
    generated_at: '2026-12-10T00:00:00Z',
    llm: {
      total_calls: 5,
      successful_calls: 3,
      validation_failed_calls: 1,
      api_error_calls: 1,
      success_rate: 0.6,
      average_success_latency_ms: 2000,
    },
    briefs: {
      total: 4,
      accepted: 1,
      rejected: 1,
      awaiting_review: 2,
      reviewed: 2,
      with_llm_calls: 2,
      acceptance_rate: 0.5,
      llm_call_rate: 0.5,
    },
  };
  try {
    let url = '';
    globalThis.fetch = async (input) => {
      url = String(input);
      return new Response(JSON.stringify(raw));
    };
    const stats = await new LearnGuardApiClient('http://api.test').getAdminStatistics();
    assert.equal(url, 'http://api.test/admin/statistics?days=7');
    assert.equal(stats.llm.successRate, 0.6);
    assert.equal(stats.briefs.withLlmCalls, 2);
    assert.equal(stats.llmDaily.items.length, 7);
    assert.equal(stats.llmDaily.items[6].totalCalls, 5);
    const html = renderToStaticMarkup(createElement(AdminStatisticsCards, { statistics: stats }));
    assert.match(html, /60%/);
    assert.match(html, /50%/);
    assert.match(html, /1 \/ 2 brief đã duyệt/);
    assert.match(html, /2 giây/);
    const empty = renderToStaticMarkup(
      createElement(AdminStatisticsCards, {
        statistics: {
          ...stats,
          llm: { ...stats.llm, totalCalls: 0, successRate: null, averageSuccessLatencyMs: null },
          briefs: { ...stats.briefs, total: 0, reviewed: 0, acceptanceRate: null, llmCallRate: null },
        },
      }),
    );
    assert.match(empty, /Chưa có brief được duyệt/);
    assert.doesNotMatch(empty, /NaN|Infinity|undefined|0%/);
    const charts = renderToStaticMarkup(createElement(AdminStatisticsCharts, { statistics: stats, days: 7, onDaysChange: () => {} }));
    assert.match(charts, /Lượng gọi LLM theo ngày/);
    assert.match(charts, /Trạng thái duyệt brief/);
    assert.match(charts, /10\/12: 5 yêu cầu, 3 hợp lệ, 1 bị loại, 1 lỗi/);
    assert.match(charts, /Xem số liệu theo ngày/);
    const emptyCharts = renderToStaticMarkup(
      createElement(AdminStatisticsCharts, {
        statistics: {
          ...stats,
          llmDaily: {
            ...stats.llmDaily,
            items: stats.llmDaily.items.map((p) => ({
              ...p,
              totalCalls: 0,
              successfulCalls: 0,
              validationFailedCalls: 0,
              apiErrorCalls: 0,
            })),
          },
          llm: { ...stats.llm, totalCalls: 0, successfulCalls: 0, validationFailedCalls: 0, apiErrorCalls: 0 },
          briefs: { ...stats.briefs, total: 0, accepted: 0, rejected: 0, awaitingReview: 0 },
        },
        days: 7,
        onDaysChange: () => {},
      }),
    );
    assert.match(emptyCharts, /Chưa có yêu cầu LLM trong 7 ngày này/);
    assert.doesNotMatch(emptyCharts, /NaN|Infinity|undefined/);
    console.log('Admin statistics: API mapping, denominators, empty state and latency display pass.');
  } finally {
    globalThis.fetch = original;
  }
}
