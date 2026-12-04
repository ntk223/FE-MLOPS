import type { ReactElement } from 'react';

/** Shared book mark for the learning-support workspace. */
export function AcademicMark({ className }: { className?: string }): ReactElement {
  return (
    <svg className={className} viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <rect x="1" y="1" width="46" height="46" rx="14" fill="currentColor" />
      <path d="M24 15c-4-3-9-3-14-2v21c5-1 10-1 14 2 4-3 9-3 14-2V13c-5-1-10-1-14 2Z" stroke="#fffdf8" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M24 15v21M14 19c2-.3 4 0 6 1M14 24c2-.3 4 0 6 1M28 20c2-1 4-1.3 6-1M28 25c2-1 4-1.3 6-1" stroke="#fffdf8" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="37" cy="11" r="4" fill="#e9c889" />
    </svg>
  );
}

export function WorkspaceIcon({ name }: { name: 'overview' | 'students' | 'quality' | 'history' }): ReactElement {
  const paths = {
    overview: <><path d="m3 10 9-7 9 7v10H3Z" /><path d="M9 20v-7h6v7" /></>,
    students: <><circle cx="9" cy="8" r="3" /><path d="M3 21v-3a6 6 0 0 1 12 0v3M17 5a3 3 0 0 1 0 6M18 15a5 5 0 0 1 3 4v2" /></>,
    quality: <><path d="M8 4H5v17h14V4h-3M8 3h8v4H8Z" /><path d="m8 14 3 3 5-6" /></>,
    history: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  };
  return <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}
