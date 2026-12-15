/** Vietnamese wording shared by the advisor screens (SCR-01..SCR-03), as in the mockups. */
import { shortDate } from './feedback';
import type { LastContact } from './work-api';

export const channels: Record<string, string> = {
  email: 'Email',
  phone: 'Điện thoại',
  in_person: 'Trực tiếp',
  online_meeting: 'Trực tuyến',
  other: 'Khác',
};
export const statuses: Record<string, string> = {
  planned: 'Đã lên kế hoạch',
  contacted: 'Đã liên hệ',
  no_response: 'Không phản hồi',
  closed: 'Đã đóng',
};
/** Status of a person in "Sinh viên của tôi". */
export const personStatuses: Record<string, string> = { not_contacted: 'Chưa liên hệ', ...statuses };
export const outcomes: Record<string, string> = {
  resolved: 'Đã ổn',
  referred: 'Chuyển tuyến hỗ trợ',
  declined: 'SV từ chối hỗ trợ',
  withdrawn: 'SV đã rút học',
  other: 'Khác',
};
export const observations: Record<string, Record<string, string>> = {
  needs_support: { yes: 'Có', no: 'Không', unclear: 'Chưa rõ' },
  main_barrier: {
    work: 'Công việc',
    course_difficulty: 'Môn khó',
    technical: 'Kỹ thuật',
    motivation: 'Động lực',
    health_family: 'Sức khỏe/gia đình',
    other: 'Khác',
  },
  support_given: { reminder: 'Nhắc nhở', study_guidance: 'Hướng dẫn học', extension: 'Gia hạn', referral: 'Chuyển tuyến' },
};

export const channelText = (code: string): string => channels[code] ?? code;
export const statusText = (code: string): string => statuses[code] ?? code;

export function lastContactText(contact: LastContact | null | undefined): string {
  if (!contact) return 'Chưa ghi nhận';
  return `${shortDate(contact.at)} (${channelText(contact.channel).toLowerCase()}, ${statusText(contact.status).toLowerCase()})`;
}
