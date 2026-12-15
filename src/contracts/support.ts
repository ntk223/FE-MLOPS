export type SupportStatus = 'not_contacted' | 'contacted' | 'following_up' | 'closed';
export type SupportAction =
  'contact_student' | 'one_to_one' | 'study_plan' | 'learning_resources' | 'refer_support' | 'monitor_progress' | 'other';
export interface SupportState {
  status: SupportStatus;
  actions: SupportAction[];
  version: number;
  updatedAt: string | null;
  updatedBy: string | null;
}
export interface SupportWrite {
  status: SupportStatus;
  actions: SupportAction[];
  note: string;
  expectedVersion: number;
  requestId: string;
}
export interface SupportSave extends SupportState {
  savedEntryId: string;
  replayed: boolean;
}
export interface ProfileHistoryEvent {
  eventId: string;
  kind: 'support_update' | 'prediction_updated' | 'brief_created' | 'brief_edited' | 'brief_decision';
  occurredAt: string;
  title: string;
  actorName: string;
  note: string | null;
  status: SupportStatus | null;
  previousStatus: SupportStatus | null;
  actions: SupportAction[];
  briefId: number | null;
  briefVersion: number | null;
}
export interface ProfileHistory {
  items: ProfileHistoryEvent[];
  limit: number;
  offset: number;
  hasMore: boolean;
  snapshotAt: string;
}
