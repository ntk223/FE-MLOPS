import assert from 'node:assert/strict';
import { workApi } from '../src/features/advisor/work-api';
import { submitManualFlag } from '../src/features/advisor/feedback';

export async function runStudentWorkflowTests(): Promise<void> {
  const requests: { url: string; method: string; body: unknown }[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    requests.push({ url: String(input), method: init?.method ?? 'GET', body: init?.body ? JSON.parse(String(init.body)) : undefined });
    return new Response(JSON.stringify({ items: [], total: 0, assigned: 1 }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };
  try {
    const student = { code_module: 'AAA', code_presentation: '2014J', student_key: 'a/b' };
    await workApi.assess(student, { verdict: 'agree' });
    await workApi.assess(student, { verdict: 'disagree', reason_code: 'other', reason: 'Lý do' });
    await workApi.defer(student, 'overloaded');
    await workApi.flag(student);
    await workApi.assignmentPage('student_key=a%2Fb&limit=50');
    await workApi.unassigned('limit=50&offset=0');
    await workApi.assign(7, [student]);
    await workApi.removeAssignments([student]);
    assert.match(requests[0].url, /\/predictions\/AAA\/2014J\/a%2Fb\/assessments$/);
    assert.deepEqual(requests[0].body, { verdict: 'agree' });
    assert.deepEqual(requests[1].body, { verdict: 'disagree', reason_code: 'other', reason: 'Lý do' });
    assert.deepEqual(requests[2].body, { reason_code: 'overloaded' });
    assert.match(requests[3].url, /\/manual-flags$/);
    assert.equal(requests[3].body, undefined);
    assert.match(requests[4].url, /\/assignments\?student_key=a%2Fb/);
    assert.match(requests[5].url, /\/assignments\/unassigned\?/);
    assert.equal(requests[6].method, 'PUT');
    assert.deepEqual(requests[6].body, { advisor_id: 7, students: [student] });
    assert.deepEqual(requests[7].body, { students: [student] });
    assert.deepEqual(await submitManualFlag(student, '2030-01-01', false), { state: 'done' });
    assert.match(requests[8].url, /\/manual-flags$/);
    assert.match(requests[9].url, /\/interventions$/);
    assert.equal(requests[9].method, 'POST');
    assert.deepEqual(requests[9].body, {
      channel: 'other',
      status: 'planned',
      note: '',
      outcome: '',
      follow_up_date: '2030-01-01',
      source: 'manual',
    });
    assert.deepEqual(await submitManualFlag(student, '2030-01-02', true), { state: 'done' });
    assert.equal((requests[10].body as { source?: string }).source, 'manual');
    await workApi.save(student, { channel: 'other', status: 'planned', note: '', outcome: '' });
    assert.equal((requests[11].body as { source?: string }).source, undefined);
  } finally {
    globalThis.fetch = original;
  }
}
