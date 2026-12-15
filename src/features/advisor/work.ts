import type { Contact, Item, Ref } from './work-api';

export function level(status: string, score: number | null, threshold: number | null): string {
  if (status !== 'scored' || score == null || threshold == null) return 'Cần xem xét thủ công';
  return score >= threshold ? 'Cao' : score >= threshold - 0.15 ? 'Trung bình' : 'Thấp';
}
export function displayLevel(status: string, riskLevel: string | null | undefined, score: number | null, threshold: number | null): string {
  if (status !== 'scored') return 'Cần xem xét thủ công';
  // The API sends advisors the Vietnamese label itself, without score or threshold.
  const labels: Record<string, string> = {
    high: 'Cao',
    medium: 'Trung bình',
    low: 'Thấp',
    Cao: 'Cao',
    'Trung bình': 'Trung bình',
    Thấp: 'Thấp',
  };
  return (riskLevel && labels[riskLevel]) || level(status, score, threshold);
}
/** Only a new or changed follow-up date has to be today or later. */
export function validateContact(status: string, outcome: string, date: string, today: string, savedDate: string | null = null): string {
  if (status === 'closed' && !outcome.trim()) return 'Vui lòng nhập kết quả khi đóng ca.';
  if (date && date !== savedDate && date < today) return 'Ngày hẹn không được ở quá khứ.';
  return '';
}
/** An existing record keeps its follow-up date; a new record starts empty. */
export function initialFollowUpDate(contact: { follow_up_date: string | null } | null): string {
  return contact?.follow_up_date ?? '';
}
/** An update omits an unchanged follow-up date (the API accepts partial updates). */
export function contactBody(
  fields: { channel: string; status: string; note: string; outcome: string },
  date: string,
  contact: { follow_up_date: string | null } | null,
): { channel: string; status: string; note: string; outcome: string; follow_up_date?: string | null } {
  if (contact && date === (contact.follow_up_date ?? '')) return { ...fields };
  return { ...fields, follow_up_date: date || null };
}
/** AC-10.1: the label of a case's source; empty when the API does not say it is manual. */
export function sourceLabel(contact: { source?: string }): string {
  return contact.source === 'manual' ? 'Thủ công' : '';
}
export function formatNumber(value: number): string {
  return value.toLocaleString('vi-VN', { maximumFractionDigits: 1 });
}
export function isForbidden(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { status?: unknown }).status === 403;
}
export function todayVietnam(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(
    new Date(),
  );
}
export function dateAfter(days: number): string {
  const date = new Date(`${todayVietnam()}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** A transferred case belongs to its current owner; admins may edit every case. */
export function canEditContact(
  user: { user_id: number; role: string } | null,
  contact: { advisor_id: number; owner_id?: number },
): boolean {
  return !!user && (user.role === 'admin' || (contact.owner_id ?? contact.advisor_id) === user.user_id);
}
export function validateOutcome(status: string, code: string, outcome: string): string {
  if (status !== 'closed') return '';
  if (!code) return 'Vui lòng chọn kết quả khi đóng ca.';
  if (code === 'other' && !outcome.trim()) return 'Vui lòng nhập kết quả khi đóng ca.';
  return '';
}

const key = (r: Ref): string => `${r.code_module}|${r.code_presentation}|${r.student_key}`;

/** Every module of every listed person points back to that person's row. */
export function peopleByModule(items: Item[]): (ref: Ref) => Item | undefined {
  const people = new Map<string, Item>();
  for (const item of items) if (item.person_key) for (const m of [item, ...(item.modules ?? [])]) people.set(key(m), item);
  return (ref) => people.get(key(ref));
}

export const attentionText = (flagged: number, total: number): string => `${flagged}/${total} môn cần chú ý`;

/** Due follow-ups come first, one row per person; both lists together hold at most `limit` people. */
export function weekRows(
  followups: Contact[],
  items: Item[],
  limit: number,
  review: Item[] = [],
): { due: Contact[]; contact: Item[]; review: Item[]; dueTotal: number; moreDue: boolean } {
  const person = peopleByModule([...items, ...review]);
  const who = (r: Ref & { person_key?: string }): string => r.person_key ?? person(r)?.person_key ?? key(r);
  const dueWho = new Set<string>();
  const unique = followups.filter((c) => !dueWho.has(who(c)) && !!dueWho.add(who(c)));
  const due = unique.slice(0, limit);
  const contact = items.filter((item) => item.category === 'not_recently_contacted' && !dueWho.has(who(item))).slice(0, limit - due.length);
  return {
    due,
    contact,
    review: review.filter((item) => !item.person_key || !dueWho.has(item.person_key)),
    dueTotal: unique.length,
    moreDue: unique.length > due.length,
  };
}
