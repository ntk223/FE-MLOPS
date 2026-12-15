import assert from 'node:assert';
import { canEditContact, displayLevel, level, validateContact, validateOutcome } from '../src/features/advisor/work';
import { shownRowCount } from '../src/pages/AdvisorWorkPage';
import type { Week } from '../src/pages/AdvisorWorkPage';

export function runAdvisorWorkTests(): void {
  const item = (id: number) => ({
    code_module: 'AAA',
    code_presentation: '2014J',
    student_key: `s${id}`,
    category: 'not_recently_contacted',
  });
  const week = (over: object) =>
    ({
      followups: [],
      assigned: 5,
      modules: [],
      predictions: null,
      priority: { today: '2026-01-01', items: [item(1), item(2), item(3)], needs_review: { total: 1, items: [item(4)] } },
      ...over,
    }) as unknown as Week;
  assert.equal(shownRowCount(week({}), 15), 4);
  assert.ok(shownRowCount(week({}), 2) < 4);
  assert.equal(shownRowCount(week({ assigned: 0 }), 15), 0);
  assert.equal(shownRowCount(week({ predictions: 0 }), 15), 0);
  assert.equal(displayLevel('scored', 'high', null, null), 'Cao');
  assert.equal(displayLevel('scored', 'medium', null, null), 'Trung bình');
  assert.equal(displayLevel('manual_review', 'high', null, null), 'Cần xem xét thủ công');
  assert.equal(validateOutcome('closed', '', ''), 'Vui lòng chọn kết quả khi đóng ca.');
  assert.ok(validateOutcome('closed', 'other', '  '));
  assert.equal(validateOutcome('closed', 'resolved', ''), '');
  assert.equal(validateOutcome('contacted', '', ''), '');
  assert.equal(canEditContact({ user_id: 2, role: 'advisor' }, { advisor_id: 1, owner_id: 2 }), true);
  assert.equal(canEditContact({ user_id: 1, role: 'advisor' }, { advisor_id: 1, owner_id: 2 }), false);
  assert.equal(canEditContact({ user_id: 1, role: 'admin' }, { advisor_id: 2 }), true);
  assert.equal(canEditContact(null, { advisor_id: 2 }), false);
  assert.equal(level('scored', 0.8, 0.5), 'Cao');
  assert.equal(level('scored', 0.4, 0.5), 'Trung bình');
  assert.equal(level('scored', 0.1, 0.5), 'Thấp');
  assert.equal(level('manual_review', null, null), 'Cần xem xét thủ công');
  assert.ok(validateContact('closed', '', '2026-01-01', '2026-01-01'));
  assert.ok(validateContact('contacted', '', '2025-12-31', '2026-01-01'));
  assert.equal(validateContact('closed', 'Đã hỗ trợ', '2026-01-01', '2026-01-01'), '');
}
