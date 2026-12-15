/** Missing values are shown as a dash, never as 0. */
export const dash = '—';

export function count(value: number | null | undefined): string {
  return value == null ? dash : value.toLocaleString('vi-VN');
}
export function percent(value: number | null | undefined): string {
  return value == null ? dash : `${Math.round(value * 100)}%`;
}
export function decimal(value: number | null | undefined): string {
  return value == null ? dash : value.toLocaleString('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
export function dateTime(iso: string | null | undefined): string {
  if (!iso) return dash;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(date);
}
