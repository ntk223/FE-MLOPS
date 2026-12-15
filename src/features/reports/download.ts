import { errorCode } from '../advisor/feedback';
import { isForbidden } from '../advisor/work';

/** Clear the missing-module placeholder in exported CSV without changing other fields. */
export async function cleanCoverageCsv(blob: Blob): Promise<Blob> {
  const source = new TextDecoder('utf-8', { ignoreBOM: true }).decode(await blob.arrayBuffer());
  const rows: string[][] = [[]];
  let field = '',
    quoted = false;
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (char === '"') {
      field += char;
      if (quoted && source[i + 1] === '"') field += source[++i];
      else quoted = !quoted;
    } else if (!quoted && (char === ',' || char === '\n' || char === '\r')) {
      rows[rows.length - 1].push(field);
      field = '';
      if (char !== ',') {
        const newline = char === '\r' && source[i + 1] === '\n' ? char + source[++i] : char;
        rows.push([newline]);
      }
    } else field += char;
  }
  rows[rows.length - 1].push(field);
  const decode = (value: string) =>
    value
      .replace(/^\uFEFF/, '')
      .replace(/^"(.*)"$/s, '$1')
      .replace(/""/g, '"');
  const column = rows[0].findIndex((value) => decode(value) === 'code_module');
  if (column < 0) return blob;
  const result = rows
    .map((row, index) => {
      const offset = index ? 1 : 0;
      if (index && row[column + offset] !== undefined && decode(row[column + offset]) === 'Không có dữ liệu') row[column + offset] = '';
      return (index ? row[0] : '') + row.slice(offset).join(',');
    })
    .join('');
  return new Blob([result], { type: blob.type });
}

export function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function exportError(error: unknown): string {
  if (isForbidden(error)) return 'Bạn không có quyền xuất dữ liệu này.';
  if (errorCode(error) === 'EXPORT_TOO_LARGE') return 'Dữ liệu xuất quá lớn (EXPORT_TOO_LARGE). Hãy lọc theo học phần hoặc đợt.';
  return 'Không thể xuất tệp. Vui lòng thử lại.';
}
