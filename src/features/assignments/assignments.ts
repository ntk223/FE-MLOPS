/** Logic behind SCR-07: batches of 500, progress, partial failure and messages. */
import type { Advisor, AdvisorLoad, Page, Ref } from '../advisor/work-api';
import { errorCode, NO_ACCESS } from '../advisor/feedback';
import { isForbidden } from '../advisor/work';

/** PUT /assignments and POST /assignments/remove accept 1 to 500 students. */
export const BATCH_SIZE = 500;

export type BatchAction = 'assign' | 'remove';

export const refKey = (s: Ref): string => JSON.stringify([s.code_module, s.code_presentation, s.student_key]);
export const toRef = (s: Ref): Ref => ({ code_module: s.code_module, code_presentation: s.code_presentation, student_key: s.student_key });
export const count = (value: number): string => value.toLocaleString('vi-VN');

export function toggleRef(selected: Ref[], student: Ref): Ref[] {
  return selected.some((s) => refKey(s) === refKey(student))
    ? selected.filter((s) => refKey(s) !== refKey(student))
    : [...selected, toRef(student)];
}

/** Ticks every row of the page, or clears them when all are already ticked. */
export function togglePage(selected: Ref[], page: Ref[]): Ref[] {
  const chosen = new Map(selected.map((s) => [refKey(s), s]));
  const all = page.every((s) => chosen.has(refKey(s)));
  for (const s of page) {
    if (all) chosen.delete(refKey(s));
    else chosen.set(refKey(s), toRef(s));
  }
  return [...chosen.values()];
}

export async function collectAll(fetchPage: (offset: number) => Promise<Page<Ref>>): Promise<Ref[]> {
  const all: Ref[] = [];
  for (;;) {
    const page = await fetchPage(all.length);
    all.push(...page.items.map(toRef));
    if (!page.items.length || all.length >= page.total) return all;
  }
}

export interface BatchResult {
  done: number;
  total: number;
  remaining: Ref[];
  error: unknown;
}

/** Stops at the first failed batch; earlier batches stay saved and are counted in `done`. */
export async function runBatches(
  students: Ref[],
  send: (batch: Ref[]) => Promise<number>,
  onProgress: (done: number, total: number) => void = () => undefined,
): Promise<BatchResult> {
  const total = students.length;
  let done = 0;
  for (let start = 0; start < total; start += BATCH_SIZE) {
    onProgress(done, total);
    try {
      done += await send(students.slice(start, start + BATCH_SIZE));
    } catch (error) {
      return { done, total, remaining: students.slice(start), error };
    }
  }
  return { done, total, remaining: [], error: null };
}

const verb = (action: BatchAction): string => (action === 'assign' ? 'phân công' : 'bỏ phân công');

export function progressText(action: BatchAction, done: number, total: number): string {
  return `Đang ${verb(action)} ${count(done)}/${count(total)}…`;
}

export function successText(action: BatchAction, done: number): string {
  return `Đã ${verb(action)} ${count(done)} sinh viên.`;
}

export function failureText(action: BatchAction, result: BatchResult): string {
  const saved = `Đã ${action === 'assign' ? 'gán' : 'bỏ phân công'} được ${count(result.done)}/${count(result.total)}.`;
  if (isForbidden(result.error)) return `${NO_ACCESS} ${saved}`;
  const code = errorCode(result.error);
  if (code === 'ASSIGNMENT_CONFLICT') return `Dữ liệu phân công vừa thay đổi (ASSIGNMENT_CONFLICT). ${saved}`;
  if (code === 'ADVISOR_NOT_FOUND') return `Không tìm thấy cố vấn đang hoạt động (ADVISOR_NOT_FOUND). Chọn cố vấn khác. ${saved}`;
  if (code === 'PREDICTION_NOT_FOUND') return `Có sinh viên không còn dự đoán (PREDICTION_NOT_FOUND). ${saved}`;
  return `Không thể ${verb(action)}. ${saved}`;
}

export function reassignWarning(students: number, advisorName: string): string {
  return `${count(students)} SV đang có cố vấn; ca đang mở sẽ chuyển sang ${advisorName}. Tiếp tục?`;
}

/** "Name (185 SV)"; the count is left out while the load figures are unavailable. */
export function advisorOption(advisor: Advisor, loads: AdvisorLoad[] | null): string {
  if (!loads) return advisor.full_name;
  return `${advisor.full_name} (${count(loads.find((l) => l.advisor_id === advisor.user_id)?.students ?? 0)} SV)`;
}
