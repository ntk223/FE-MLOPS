/** Quick actions of the assistant and the text its "copy" button takes. */
export const CALL_OPENING = { label: 'Mở đầu cuộc gọi', prompt: 'Gợi ý cách mở đầu cuộc gọi hỏi thăm sinh viên này.' };
export const DRAFT_MESSAGE = { label: 'Soạn tin nhắn', prompt: 'Soạn một tin nhắn ngắn, thân thiện để gửi sinh viên này.' };
export const FILL_FROM_NOTE = 'Điền phiếu từ ghi chú';

const plain = (line: string): string => line.replace(/\*+/g, '').trim();

/** The quoted lines when the reply has them, otherwise the reply without its markers and warnings. */
export function draftText(content: string): string {
  const lines = content.split('\n').map((line) => line.trim());
  const quoted = lines.filter((line) => line.startsWith('>')).map((line) => plain(line.replace(/^>\s*/, '')).replace(/^["“]|["”]$/g, ''));
  if (quoted.length) return quoted.join('\n').trim();
  return lines
    .filter((line) => !line.startsWith('⚠'))
    .map((line) => plain(line.replace(/^\[TẠM THỜI\]/, '')))
    .join('\n')
    .trim();
}
