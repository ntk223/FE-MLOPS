/** CHAT-01-fe: suggest-update, merging a suggestion into the form, and the assistant's pieces. */
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { LearnGuardApiClient } from '../src/api/client';
import { MockApiClient, suggestByKeyword } from '../src/mocks/mock-client';
import { MessageBubble, SuggestionCard, TypingIndicator } from '../src/components/chat/AssistantChat';
import { ContactForm, contactSubmission } from '../src/components/ContactDrawer';
import { formReducer, initialFormState, suggestedValues } from '../src/features/advisor/suggestion';
import type { FormState } from '../src/features/advisor/suggestion';
import type { Contact } from '../src/features/advisor/work-api';
import { draftText } from '../src/features/chat/draft';
import { button, html, noop, withBrowser } from './ui-helpers';

const student = { code_module: 'AAA', code_presentation: '2014J', student_key: 'SV-1' };
const today = '2026-12-09';
const retryDate = '2026-12-11';
const fill = (state: FormState, fields: Record<string, string>): FormState =>
  formReducer(state, { type: 'fill', fields, today, retryDate });
const edit = (state: FormState, key: 'note' | 'status' | 'barrier' | 'channel' | 'date', value: string): FormState =>
  formReducer(state, { type: 'edit', key, value, retryDate });

function mergeTests(): void {
  // Unknown codes, past or malformed dates and empty values never reach the form.
  assert.deepEqual(
    suggestedValues({ channel: 'sms', status: 'toString', barrier: 'work', follow_up_date: '2026-12-01', note: '  ' }, today),
    { barrier: 'work' },
  );
  assert.deepEqual(suggestedValues({ follow_up_date: 'thứ Sáu' }, today), {});

  const fresh = fill(initialFormState(null), { channel: 'phone', barrier: 'work' });
  assert.equal(fresh.values.channel, 'phone');
  assert.deepEqual([fresh.ai, fresh.pending, fresh.filled], [['channel', 'barrier'], null, 2]);

  // Input the advisor typed is kept until they confirm.
  const typed = edit(initialFormState(null), 'note', 'ghi chú của tôi');
  const clash = fill(typed, { note: 'gợi ý', barrier: 'work' });
  assert.equal(clash.values.note, 'ghi chú của tôi');
  assert.deepEqual([clash.pending, clash.ai], [{ note: 'gợi ý' }, ['barrier']]);
  assert.equal(formReducer(clash, { type: 'keep' }).values.note, 'ghi chú của tôi');
  const replaced = formReducer(clash, { type: 'replace', retryDate });
  assert.deepEqual([replaced.values.note, replaced.pending, replaced.filled], ['gợi ý', null, 2]);
  assert.ok(replaced.ai.includes('note'));
  // Editing a suggested field drops its mark and protects it from the next suggestion.
  const corrected = edit(replaced, 'barrier', 'technical');
  assert.ok(!corrected.ai.includes('barrier'));
  assert.deepEqual(fill(corrected, { barrier: 'work' }).pending, { barrier: 'work' });
  // A suggestion may replace an earlier suggestion without asking.
  assert.equal(fill(fresh, { barrier: 'technical' }).values.barrier, 'technical');

  // Values already saved on a case count as the advisor's own.
  const saved: Contact = {
    ...student,
    intervention_id: 7,
    advisor_id: 3,
    advisor_name: 'B',
    channel: 'email',
    status: 'planned',
    note: null,
    outcome: null,
    follow_up_date: null,
    created_at: '2026-12-01T00:00:00Z',
    contacted_at: null,
  };
  const existing = fill(initialFormState(saved), { channel: 'phone', note: 'mới' });
  assert.deepEqual([existing.values.channel, existing.pending, existing.values.note], ['email', { channel: 'phone' }, 'mới']);

  // A follow-up date is never selected implicitly.
  assert.equal(fill(initialFormState(null), { status: 'no_response' }).values.date, '');
  assert.equal(fill(initialFormState(null), { status: 'no_response', follow_up_date: '2026-12-20' }).values.date, '2026-12-20');
  assert.equal(fill(edit(initialFormState(null), 'date', '2026-12-30'), { status: 'no_response' }).values.date, '2026-12-30');

  // The merged values are what "Lưu" sends.
  const body = contactSubmission({ ...fresh.values, status: 'contacted' }, null, today);
  assert.ok('body' in body && body.body.main_barrier === 'work' && body.body.channel === 'phone');
}

function renderTests(): void {
  const initial = initialFormState(null).values;
  assert.equal(initial.channel, '');
  assert.equal(initial.status, '');
  assert.equal(initial.date, '');
  assert.ok('error' in contactSubmission(initial, null, today));
  assert.ok('error' in contactSubmission({ ...initial, channel: 'email' }, null, today));
  assert.ok('body' in contactSubmission({ ...initial, channel: 'email', status: 'contacted' }, null, today));
  const done = html(
    createElement(ContactForm, {
      student,
      contact: null,
      fill: { seq: 1, fields: { channel: 'phone', status: 'contacted' } },
      onSaved: noop,
      onCancel: noop,
    }),
  );
  assert.match(done, /Sẽ chuyển sang Xong/);
  const deferred = html(
    createElement(ContactForm, {
      student,
      contact: null,
      fill: { seq: 1, fields: { status: 'contacted', follow_up_date: '2099-12-20' } },
      onSaved: noop,
      onCancel: noop,
    }),
  );
  assert.match(deferred, /Sẽ hoãn đến 20\/12\/2099/);
  const form = html(
    createElement(ContactForm, { student, contact: null, fill: { seq: 1, fields: { channel: 'phone' } }, onSaved: noop, onCancel: noop }),
  );
  assert.match(form, /Đã điền 1 mục theo gợi ý\. Kiểm tra rồi bấm Lưu\.[\s\S]*Kênh \* <span[^>]*>AI gợi ý</);
  assert.equal(form.match(/AI gợi ý/g)?.length, 1);

  const card = html(
    createElement(SuggestionCard, {
      suggestion: { fields: { status: 'contacted', barrier: 'work' }, source: 'rules' },
      applied: false,
      onFill: noop,
    }),
  );
  assert.match(card, /Trạng thái[\s\S]*Rào cản chính[\s\S]*Công việc[\s\S]*theo từ khóa/);
  assert.match(button(card, 'Điền vào phiếu'), /type="button"/);
  const none = html(createElement(SuggestionCard, { suggestion: { fields: {}, source: 'llm' }, applied: false, onFill: noop }));
  assert.ok(!none.includes('Điền vào phiếu'));

  const message = {
    messageId: 1,
    sessionId: 1,
    role: 'assistant' as const,
    content: 'Tin nhắn gợi ý:\n\n> Chào em.',
    citedEvidence: [],
    tokensUsed: 0,
    createdAt: null,
  };
  assert.match(html(createElement(MessageBubble, { message })), />Sao chép</);
  assert.ok(!html(createElement(MessageBubble, { message: { ...message, content: '**Chào** em' } })).includes('Sao chép'));
  assert.match(
    html(createElement(MessageBubble, { message: { ...message, content: '**Chào** em' }, draft: true })),
    /<strong>Chào<\/strong> em[\s\S]*Sao chép/,
  );
  assert.equal(draftText(message.content), 'Chào em.');
  assert.equal(draftText('[TẠM THỜI] **Chào** em\n⚠️ cảnh báo'), 'Chào em');
  assert.match(html(createElement(TypingIndicator)), /role="status" aria-label="Trợ lý đang trả lời"/);
}

async function apiTests(): Promise<void> {
  await withBrowser(async (reply) => {
    const sent = reply(() => [200, { fields: { status: 'contacted' }, source: 'llm' }]);
    const result = await new LearnGuardApiClient('http://api').suggestUpdate(5, 'đã gọi');
    assert.deepEqual(result, { fields: { status: 'contacted' }, source: 'llm' });
    assert.deepEqual(sent, [{ url: 'http://api/briefs/chat/sessions/5/suggest-update', method: 'POST', body: { advisor_note: 'đã gọi' } }]);
  });

  const note = 'Đã gọi điện, bạn ấy đang đi làm thêm, hẹn tuần sau';
  assert.deepEqual(suggestByKeyword(note, new Date('2026-12-09T03:00:00Z')), {
    channel: 'phone',
    status: 'contacted',
    barrier: 'work',
    follow_up_date: '2026-12-16',
    note,
  });
  assert.deepEqual(suggestByKeyword('xin chào'), { note: 'xin chào' });
  await assert.rejects(new MockApiClient().suggestUpdate(999, 'x'));
}

export async function runAssistantPanelTests(): Promise<void> {
  mergeTests();
  renderTests();
  await apiTests();
  console.log('assistant panel tests passed');
}
