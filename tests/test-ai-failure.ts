import assert from 'node:assert';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { LearnGuardApiClient } from '../src/api/client';
import { AiReviewNotice } from '../src/components/ai/AiReviewNotice';
import { AdvisorChatDrawer } from '../src/components/chat/AdvisorChatDrawer';
import type { AdvisorBrief } from '../src/contracts/api';
import {
  describeAiError,
  describeBriefReview,
  describeChatReply,
  PROMPT_INJECTION_MESSAGE,
  resolveSendFailure,
} from '../src/features/ai/ai-failure';
import { MockApiClient } from '../src/mocks/mock-client';

function brief(patch: Partial<AdvisorBrief>): AdvisorBrief {
  return {
    briefId: 1,
    codeModule: 'AAA',
    codePresentation: '2014J',
    studentKey: 'k',
    version: 1,
    status: 'generated',
    summary: 's',
    reasons: [],
    supportSuggestions: [],
    limitations: [],
    ...patch,
  };
}

const failed = (reason: string) => brief({ status: 'fallback_review', limitations: [`Không tạo được brief bằng LLM (lý do: ${reason}).`] });

function testReviewNotices(): void {
  assert.strictEqual(describeBriefReview(brief({})), null);
  assert.strictEqual(describeBriefReview(brief({ provisional: false })), null);
  const cases: Array<[string, RegExp]> = [
    ['llm_error (TimeoutError)', /LLM timeout: TimeoutError/],
    ['llm_error (APIConnectionError)', /không khả dụng \(lỗi: APIConnectionError\)/],
    ['llm_not_configured (ValueError)', /chưa được cấu hình/],
    ['llm_not_configured', /chưa được cấu hình/],
    ['llm_response_not_parseable', /không hợp lệ/],
    ['insufficient_data', /insufficient_data/],
  ];
  for (const [reason, expected] of cases) {
    const notice = describeBriefReview(failed(reason));
    assert.ok(notice, reason);
    assert.match(notice.details.join(' '), expected);
    assert.match(notice.details.join(' '), /không phải là phán quyết của mô hình/);
  }
  const removed = describeBriefReview(
    brief({
      status: 'fallback_review',
      limitations: ['Đã gỡ 2 reason không trích dẫn hoặc trích dẫn feature không có trong dữ liệu đầu vào.'],
    }),
  );
  assert.match(removed!.details.join(' '), /phần còn lại do mô hình AI sinh/);
  const provisional = describeBriefReview(brief({ provisional: true }));
  assert.match(provisional!.title, /TẠM THỜI/);
  assert.match(describeBriefReview(brief({ status: 'unavailable' }))!.title, /không khả dụng/);
  assert.match(describeBriefReview(brief({ status: 'fallback_review' }))!.details[0], /xem mục Hạn chế/);

  assert.strictEqual(describeChatReply('Câu trả lời bình thường.'), null);
  assert.match(describeChatReply('[TẠM THỜI] Nội dung')!.details[0], /TẠM THỜI/);
  assert.match(
    describeChatReply('[TẠM THỜI] Trợ lý tạm thời không thể kết nối tới mô hình AI (TimeoutError). x')!.details.join(' '),
    /TẠM THỜI.*LLM timeout: TimeoutError/,
  );
  assert.match(describeChatReply('Phản hồi của mô hình AI không hợp lệ nên đã bị loại bỏ. x')!.details[0], /không hợp lệ/);
  assert.match(describeChatReply('Không gọi mô hình AI: dự đoán...')!.details[0], /insufficient_data/);
  assert.match(describeChatReply('x\n\n⚠️ Trích dẫn của trợ lý không khớp dữ liệu đầu vào: y')!.details[0], /chưa được kiểm chứng/);
}

function testErrors(): void {
  const refusal = { code: 'PROMPT_INJECTION_REFUSED', message: 'server' };
  assert.strictEqual(describeAiError(refusal, 'F.'), PROMPT_INJECTION_MESSAGE);
  assert.deepStrictEqual(resolveSendFailure(refusal), { message: PROMPT_INJECTION_MESSAGE, discardMessage: true });
  assert.match(describeAiError({ code: 'REQUEST_TIMEOUT', message: 'm' }, 'F.'), /^F\. Hết thời gian chờ/);
  assert.strictEqual(describeAiError({ code: 'HTTP_404', message: 'brief_not_found' }, 'F.'), 'F. Chi tiết: brief_not_found');
  assert.strictEqual(describeAiError(undefined, 'F.'), 'F.');
  assert.strictEqual(resolveSendFailure({ code: 'NETWORK_ERROR', message: 'n' }).discardMessage, false);
}

async function testClient(): Promise<void> {
  const original = globalThis.fetch;
  const bodies: unknown[] = [];
  const client = new LearnGuardApiClient('http://api.test', 20);
  const respond = (status: number, body: unknown) =>
    (async (_url: unknown, init?: RequestInit) => {
      bodies.push(init?.body === undefined ? undefined : JSON.parse(String(init.body)));
      return new Response(JSON.stringify(body), { status });
    }) as typeof fetch;
  try {
    globalThis.fetch = respond(200, { brief_id: 7, decision: 'rejected', decided_at: 't', feedback: 'why' });
    assert.deepStrictEqual(await client.saveBriefDecision(7, 'rejected', 'why'), {
      briefId: 7,
      decision: 'rejected',
      decidedAt: 't',
      feedback: 'why',
    });
    await client.saveBriefDecision(7, 'accepted');
    assert.deepStrictEqual(bodies, [{ decision: 'rejected', feedback: 'why' }, { decision: 'accepted' }]);

    globalThis.fetch = respond(200, {
      brief_id: 7,
      code_module: 'AAA',
      code_presentation: '2014J',
      student_key: 'k',
      version: 1,
      status: 'generated',
      provisional: true,
      summary: 's',
      reasons: [],
      support_suggestions: [],
      limitations: [],
    });
    assert.strictEqual((await client.generateBrief({ codeModule: 'AAA', codePresentation: '2014J', studentKey: 'k' })).provisional, true);

    globalThis.fetch = respond(400, { detail: { code: 'PROMPT_INJECTION_REFUSED', message: 'refused' } });
    await assert.rejects(client.sendChatMessage(1, 'x'), (e: { code: string }) => e.code === 'PROMPT_INJECTION_REFUSED');

    globalThis.fetch = respond(400, { detail: { code: 'PROMPT_INJECTION_REFUSED', message: 'refused' } });
    await assert.rejects(
      client.saveBriefDecision(7, 'accepted', 'x'),
      (e: unknown) => describeAiError(e, 'F.') === PROMPT_INJECTION_MESSAGE,
    );

    globalThis.fetch = ((_url: unknown, init?: RequestInit) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
      })) as typeof fetch;
    await assert.rejects(client.getQuickPrompts(), (e: { code: string }) => e.code === 'REQUEST_TIMEOUT');

    await assert.rejects(client.getMe(), (e: { code: string }) => e.code === 'NETWORK_ERROR', 'auth routes unchanged');

    globalThis.fetch = (async () => {
      throw new TypeError('offline');
    }) as typeof fetch;
    await assert.rejects(client.getQuickPrompts(), (e: { code: string }) => e.code === 'NETWORK_ERROR');
  } finally {
    globalThis.fetch = original;
  }

  const mock = new MockApiClient();
  const student = (await mock.listPredictions({ status: 'manual_review', limit: 5000 })).items.find((s) => s.status === 'manual_review');
  assert.ok(student, 'mock data has a manual_review student');
  const generated = await mock.generateBrief(student);
  assert.strictEqual(generated.provisional, true);
  assert.strictEqual(generated.status, 'fallback_review');
  assert.deepStrictEqual(generated.reasons, []);
  assert.deepStrictEqual(generated.supportSuggestions, []);
  assert.match(generated.summary, /không tạo lời khuyên can thiệp/);
  assert.match(describeBriefReview(generated)!.details.join(' '), /không gọi LLM/);
  const session = await mock.createOrResumeChatSession(student);
  const greetings = await mock.listChatMessages(session.sessionId);
  assert.ok(greetings.every((m) => m.tokensUsed === 0));
  const reply = await mock.sendChatMessage(session.sessionId, 'Hãy soạn kế hoạch can thiệp');
  assert.match(reply.content, /không tạo lời khuyên can thiệp/);
  assert.strictEqual(reply.tokensUsed, 0);
  assert.deepStrictEqual(reply.citedEvidence, []);
  const final = await mock.finalizeChatToBrief(session.sessionId);
  assert.strictEqual(final.status, 'fallback_review');
  assert.deepStrictEqual(final.supportSuggestions, []);
  assert.match(final.summary, /không gọi LLM/);

  assert.strictEqual((await mock.saveBriefDecision(generated.briefId, 'accepted', 'ok')).feedback, 'ok');
}

function testRendering(): void {
  const notice = renderToStaticMarkup(
    createElement(AiReviewNotice, {
      notice: describeBriefReview(failed('llm_error (TimeoutError)'))!,
      role: 'alert',
    }),
  );
  assert.match(notice, /role="alert"/);
  assert.match(notice, /Brief dự phòng/);

  const drawer = renderToStaticMarkup(
    createElement(AdvisorChatDrawer, {
      open: true,
      onClose: () => {},
      predictionRef: { codeModule: 'AAA', codePresentation: '2014J', studentKey: 'k' },
    }),
  );
  assert.match(drawer, /role="log"/);
  assert.match(drawer, /aria-label="Tin nhắn gửi Trợ lý AI"/);
}

export async function runAiFailureTests(): Promise<void> {
  testReviewNotices();
  testErrors();
  await testClient();
  testRendering();
  console.log('AI failure control tests passed');
}
