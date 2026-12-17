import { LearnGuardApiClient } from '../../api/client';
import type { Trajectory } from './trajectory';
import type { StreamAction, StreamState } from '../admin/stream';

const client = new LearnGuardApiClient((import.meta.env.VITE_BACKEND_API_URL ?? '').trim());
export interface Ref {
  code_module: string;
  code_presentation: string;
  student_key: string;
}
export interface Contact extends Ref {
  person_key?: string;
  source?: 'manual' | 'list';
  intervention_id: number;
  advisor_id: number;
  owner_id?: number;
  outcome_code?: string | null;
  needs_support?: string | null;
  main_barrier?: string | null;
  support_given?: string | null;
  advisor_name: string;
  channel: string;
  status: string;
  note: string | null;
  outcome: string | null;
  follow_up_date: string | null;
  created_at: string;
  contacted_at: string | null;
}
export interface LastContact {
  at: string;
  status: string;
  channel: string;
  advisor_name: string;
}
/** One module of a person. `level` uses the same words as the work list. */
export interface PersonModule extends Ref {
  level: string | null;
  flagged: boolean;
}
export interface Person {
  person_key: string;
  modules: PersonModule[];
}
export interface MyStudent extends Person {
  level: string | null;
  flagged_modules: number;
  total_modules: number;
  last_contact: string | null;
  follow_up_date: string | null;
  status: string;
  reasons?: { code: string; label: string }[];
  board_state?: 'on_board' | null;
}
export interface MyStudents {
  summary: { total: number; needs_attention: number; not_contacted: number; due_follow_up: number };
  total: number;
  page: number;
  page_size: number;
  items: MyStudent[];
}
export interface AssignmentSettings {
  max_students_per_advisor: number;
  unassigned_count: number;
}
export interface Item extends Ref {
  person_key?: string;
  modules?: PersonModule[];
  flagged_modules?: number;
  total_modules?: number;
  category?: string;
  status: string;
  risk_level?: string | null;
  risk_score: number | null;
  threshold: number | null;
  trend: string;
  reasons: string[];
  last_contact: LastContact | null;
  follow_up_date?: string | null;
  cutoff_day?: number;
  scored_at?: string | null;
  last_deferral?: { reason_code: string; created_at: string } | null;
}
export interface Priority {
  items: Item[];
  follow_up_total: number;
  needs_review: { total: number; items: Item[] };
  today: string;
  capacity?: number;
}
export interface Fact {
  name: string;
  label: string;
  unit: string;
  value: number;
  class_median: number | null;
  class_size: number | null;
}
export interface Detail extends Item {
  facts: Fact[];
  cutoff_day: number;
  action_data_available?: boolean;
}
export interface ContactInput {
  channel: string;
  status: string;
  note: string;
  outcome: string;
  source?: 'manual';
  follow_up_date?: string | null;
  outcome_code?: string | null;
  needs_support?: string | null;
  main_barrier?: string | null;
  support_given?: string | null;
}
export interface CoverageCounts {
  students: number;
  needing_contact: number;
  not_yet_contacted: number;
  needs_review: number;
  follow_ups_overdue: number;
}
export interface Assignment extends Ref {
  advisor_id: number;
  advisor_name: string;
  assigned_at?: string;
}
export interface Assessment {
  assessment_id: number;
  advisor_name: string;
  verdict: string;
  reason_code: string | null;
  reason: string | null;
  created_at: string;
}
export interface Deferral {
  deferral_id: number;
  advisor_name: string;
  reason_code: string;
  created_at: string;
}
/** One profile from GET /predictions/by-student; advisors get a level, never a score. */
export interface StudentMatch extends Ref {
  status: string;
  risk_level?: string | null;
  risk_score?: number | null;
  threshold?: number | null;
  last_contact?: LastContact | null;
  action_data_available?: boolean;
}
export interface Page<T> {
  items: T[];
  total: number;
  limit: number;
  offset: number;
}
export interface Advisor {
  user_id: number;
  full_name: string;
  email: string;
}
export interface AdvisorLoad {
  advisor_id: number | null;
  advisor_name: string;
  students: number | null;
  open_cases?: number | null;
  follow_ups_overdue: number | null;
}
export const studentPath = (r: Ref): string =>
  `/predictions/${encodeURIComponent(r.code_module)}/${encodeURIComponent(r.code_presentation)}/${encodeURIComponent(r.student_key)}`;
/** The assignment endpoints reject extra fields, and a selected table row carries some. */
const toRef = ({ code_module, code_presentation, student_key }: Ref): Ref => ({ code_module, code_presentation, student_key });
export const workApi = {
  myStudents: (query: string) => client.request<MyStudents>(`/me/students?${query}`),
  myStudent: (personKey: string) => client.request<Person>(`/me/students/${encodeURIComponent(personKey)}`),
  assignmentSettings: () => client.request<AssignmentSettings>('/admin/assignment-settings'),
  saveAssignmentSettings: (max_students_per_advisor: number) =>
    client.request('/admin/assignment-settings', { method: 'PUT', body: { max_students_per_advisor } }),
  coverage: () => client.request<{ totals: CoverageCounts }>('/coverage/summary'),
  advisorLoads: () => client.request<{ by_advisor: AdvisorLoad[] }>('/coverage/summary'),
  priority: (module = '') =>
    client.request<Priority>(`/priority-list?assigned=me${module ? `&code_module=${encodeURIComponent(module)}` : ''}`),
  /** 500 is the API maximum; the items feed the "Học phần" filter. */
  assignments: () => client.request<{ items: Ref[]; total: number }>('/assignments?limit=500'),
  /** Zero means none of my students has been scored yet. */
  predictionTotal: (module = '') =>
    client.request<{ total: number }>(`/predictions?assigned=me&limit=1${module ? `&code_module=${encodeURIComponent(module)}` : ''}`),
  exportQueue: (module: string, limit: number) =>
    client.request<Blob>(
      `/priority-list/export.csv?assigned=me&limit=${limit}${module ? `&code_module=${encodeURIComponent(module)}` : ''}`,
      { blob: true },
    ),
  currentUser: () => client.request<{ user_id: number; role: string }>('/auth/me'),
  followups: (daysAhead = 0) => client.request<{ items: Contact[]; total: number; today: string }>(`/follow-ups?days_ahead=${daysAhead}`),
  detail: (r: Ref) => client.request<Detail>(studentPath(r)),
  activity: (r: Ref) =>
    client.getStudentActivity({ codeModule: r.code_module, codePresentation: r.code_presentation, studentKey: r.student_key }),
  stream: () => client.request<StreamState>('/admin/stream'),
  streamCommand: (action: StreamAction) => client.request('/admin/stream/commands', { method: 'POST', body: { action } }),
  trajectory: (r: Ref) => client.request<Trajectory>(`${studentPath(r)}/trajectory`),
  contacts: (r: Ref) => client.request<{ items: Contact[]; total: number }>(`${studentPath(r)}/interventions`),
  save: (r: Ref, body: ContactInput, id?: number) =>
    client.request<Contact>(`${studentPath(r)}/interventions${id === undefined ? '' : `/${id}`}`, {
      method: id === undefined ? 'POST' : 'PUT',
      body,
    }),
  assess: (r: Ref, body: { verdict: 'agree' | 'disagree'; reason_code?: string; reason?: string }) =>
    client.request(`${studentPath(r)}/assessments`, { method: 'POST', body }),
  defer: (r: Ref, reason_code: string) => client.request(`${studentPath(r)}/deferrals`, { method: 'POST', body: { reason_code } }),
  assessments: (r: Ref) => client.request<{ items: Assessment[] }>(`${studentPath(r)}/assessments`),
  deferrals: (r: Ref) => client.request<{ items: Deferral[] }>(`${studentPath(r)}/deferrals`),
  byStudent: (studentKey: string) => client.request<{ items: StudentMatch[] }>(`/predictions/by-student/${encodeURIComponent(studentKey)}`),
  flag: (r: Ref) => client.request(`${studentPath(r)}/manual-flags`, { method: 'POST' }),
  assignmentPage: (query: string) => client.request<Page<Assignment>>(`/assignments?${query}`),
  unassigned: (query: string) => client.request<Page<Ref>>(`/assignments/unassigned?${query}`),
  advisors: () => client.request<{ items: Advisor[] }>('/assignments/advisors'),
  assign: (advisor_id: number, students: Ref[]) =>
    client.request<{ assigned: number }>('/assignments', { method: 'PUT', body: { advisor_id, students: students.map(toRef) } }),
  removeAssignments: (students: Ref[]) =>
    client.request<{ removed: number }>('/assignments/remove', { method: 'POST', body: { students: students.map(toRef) } }),
};
