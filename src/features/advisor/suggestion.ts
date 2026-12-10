/** State of the status-update form, including how an assistant suggestion is merged into it. */
import type { SuggestedFields } from '../../contracts/api';
import type { Contact } from './work-api';
import { channels, observations, statuses } from './labels';
import { initialFollowUpDate } from './work';
import { shortDate } from './feedback';

export interface ContactValues {
  channel: string;
  status: string;
  note: string;
  outcome: string;
  outcomeCode: string;
  date: string;
  needsSupport: string;
  barrier: string;
  support: string;
}

export type FieldKey = 'channel' | 'status' | 'date' | 'note' | 'needsSupport' | 'barrier' | 'support';
export type Suggested = Partial<Record<FieldKey, string>>;

export const FIELD_LABEL: Record<FieldKey, string> = {
  channel: 'Kênh', status: 'Trạng thái', date: 'Hẹn theo dõi', note: 'Ghi chú',
  needsSupport: 'Cần hỗ trợ?', barrier: 'Rào cản chính', support: 'Hỗ trợ đã làm',
};

const OPTIONS: Partial<Record<FieldKey, Record<string, string>>> = {
  channel: channels, status: statuses,
  needsSupport: observations.needs_support, barrier: observations.main_barrier, support: observations.support_given,
};

/** Keeps only values the form accepts: known codes, a real date from today on, a note within the limit. */
export function suggestedValues(fields: SuggestedFields, today: string): Suggested {
  const raw: Suggested = {
    channel: fields.channel, status: fields.status, date: fields.follow_up_date, note: fields.note?.trim().slice(0, 2000),
    needsSupport: fields.needs_support, barrier: fields.barrier, support: fields.support_given,
  };
  const result: Suggested = {};
  for (const [key, value] of Object.entries(raw) as [FieldKey, unknown][]) {
    if (typeof value !== 'string' || !value) continue;
    const options = OPTIONS[key];
    if (options && !Object.prototype.hasOwnProperty.call(options, value)) continue;
    if (key === 'date' && !(/^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && value >= today)) continue;
    result[key] = value;
  }
  return result;
}

export function valueText(key: FieldKey, value: string): string {
  if (key === 'date') return value ? `${shortDate(value)}/${value.slice(0, 4)}` : '';
  return OPTIONS[key]?.[value] ?? value;
}

export interface FormState {
  values: ContactValues;
  /** Fields holding the advisor's own input (typed now, or already saved on the case). */
  own: FieldKey[];
  /** Fields still holding an assistant suggestion. */
  ai: FieldKey[];
  /** Suggestions that would replace the advisor's input; applied only after confirmation. */
  pending: Suggested | null;
  /** Number of fields the last suggestion filled; null before any. */
  filled: number | null;
  dateBeforeRetry: string | null;
}

export type FormAction =
  | { type: 'edit'; key: keyof ContactValues; value: string; retryDate: string }
  | { type: 'fill'; fields: SuggestedFields; today: string; retryDate: string }
  | { type: 'replace'; retryDate: string }
  | { type: 'keep' };

export function initialFormState(contact: Contact | null): FormState {
  const values: ContactValues = {
    channel: contact?.channel ?? '',
    status: contact?.status ?? '',
    note: contact?.note ?? '',
    outcome: contact?.outcome ?? '',
    outcomeCode: contact?.outcome_code ?? '',
    date: initialFollowUpDate(contact),
    needsSupport: contact?.needs_support ?? '',
    barrier: contact?.main_barrier ?? '',
    support: contact?.support_given ?? '',
  };
  const own = contact ? (Object.keys(FIELD_LABEL) as FieldKey[]).filter(key => values[key]) : [];
  return { values, own, ai: [], pending: null, filled: null, dateBeforeRetry: null };
}

const without = <T,>(list: T[], item: T): T[] => list.filter(entry => entry !== item);

function withStatus(state: FormState, status: string, _retryDate: string): FormState {
  return { ...state, values: { ...state.values, status } };
}

function applySuggestion(state: FormState, suggested: Suggested, retryDate: string): FormState {
  let next = state;
  const { status, ...rest } = suggested;
  if (status !== undefined) {
    // The automatic retry date must not replace a date the advisor chose or one the assistant read.
    next = rest.date === undefined && !next.own.includes('date')
      ? withStatus(next, status, retryDate)
      : { ...next, values: { ...next.values, status } };
  }
  const keys = Object.keys(suggested) as FieldKey[];
  return {
    ...next,
    values: { ...next.values, ...rest },
    own: next.own.filter(key => !keys.includes(key)),
    ai: [...new Set([...next.ai, ...keys])],
    dateBeforeRetry: rest.date !== undefined ? null : next.dateBeforeRetry,
  };
}

export function formReducer(state: FormState, action: FormAction): FormState {
  if (action.type === 'keep') return { ...state, pending: null };
  if (action.type === 'replace') {
    if (!state.pending) return state;
    const count = Object.keys(state.pending).length;
    return { ...applySuggestion(state, state.pending, action.retryDate), pending: null, filled: (state.filled ?? 0) + count };
  }
  if (action.type === 'fill') {
    const free: Suggested = {};
    const clashes: Suggested = {};
    for (const [key, value] of Object.entries(suggestedValues(action.fields, action.today)) as [FieldKey, string][]) {
      const current = state.values[key];
      if (current === value) continue;
      if (state.own.includes(key) && current) clashes[key] = value;
      else free[key] = value;
    }
    return {
      ...applySuggestion(state, free, action.retryDate),
      pending: Object.keys(clashes).length ? clashes : null,
      filled: Object.keys(free).length,
    };
  }
  const { key, value, retryDate } = action;
  const field = key as FieldKey;
  const next = key === 'status' ? withStatus(state, value, retryDate)
    : { ...state, values: { ...state.values, [key]: value }, dateBeforeRetry: key === 'date' ? null : state.dateBeforeRetry };
  if (!(key in FIELD_LABEL)) return next;
  const rest = { ...next.pending };
  delete rest[field];
  return {
    ...next,
    own: [...without(next.own, field), field],
    ai: without(next.ai, field),
    pending: Object.keys(rest).length ? rest : null,
  };
}
