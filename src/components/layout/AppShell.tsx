import { useEffect, useState } from 'react';
import type { ReactElement, ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import type { UserRole } from '../../contracts/api';
import { AcademicMark } from '../brand/AcademicMark';
import { Icon } from '../ui/Icon';
import type { IconName } from '../ui/Icon';
import styles from './AppShell.module.css';
import { reportsApi } from '../../features/reports/api';
import type { SystemInfo } from '../../features/reports/api';

export interface AppShellProps {
  children: ReactNode;
  /** Display name shown in the sidebar footer. */
  displayName: string;
  role: UserRole;
  onLogout: () => void;
}

const roleLabel: Record<UserRole, string> = {
  advisor: 'Cố vấn',
  admin: 'Quản trị',
  manager: 'Quản lý',
};

interface NavEntry {
  to: string;
  label: string;
  icon: IconName;
  end?: boolean;
}

const NAV: Record<UserRole, NavEntry[]> = {
  advisor: [
    { to: '/overview', label: 'Tổng quan học tập', icon: 'home' },
    { to: '/priority-list', label: 'Bảng việc', icon: 'today' },
    { to: '/students', label: 'Tất cả sinh viên', icon: 'students' },
    { to: '/follow-ups', label: 'Theo dõi đến hạn', icon: 'clock' },
    { to: '/about', label: 'Hệ thống hoạt động thế nào', icon: 'info' },
  ],
  manager: [
    { to: '/coverage', label: 'Độ phủ hỗ trợ', icon: 'chart' },
    { to: '/about', label: 'Hệ thống hoạt động thế nào', icon: 'info' },
  ],
  admin: [
    { to: '/overview', label: 'Tổng quan', icon: 'home' },
    { to: '/', label: 'Hồ sơ học tập', icon: 'students', end: true },
    { to: '/assignments', label: 'Phân công', icon: 'assign' },
    { to: '/coverage', label: 'Độ phủ', icon: 'chart' },
    { to: '/feedback', label: 'Phản hồi', icon: 'chat' },
    { to: '/audit', label: 'Nhật ký', icon: 'list' },
    { to: '/evaluations', label: 'Đánh giá tự động', icon: 'check' },
    { to: '/model-quality', label: 'Chất lượng mô hình', icon: 'shield' },
    { to: '/stream', label: 'Luồng dữ liệu', icon: 'chart' },
  ],
};

export function provenanceText(_role: UserRole, info: SystemInfo | null): string {
  const term = info?.current_presentation ? `Kỳ ${info.current_presentation} · ` : '';
  return `${term}Phiên bản mô hình: ${info?.model_version ?? 'chưa đo'} · Ngày dữ liệu: ${info?.data_snapshot_date ?? 'chưa đo'}`;
}

export function AppShell({ children, displayName, role, onLogout }: AppShellProps): ReactElement {
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const [provenance, setProvenance] = useState<SystemInfo | null>(null);
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    let active = true;
    setProvenance(null);
    void reportsApi
      .systemInfo()
      .then((info) => {
        if (active) setProvenance(info);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [role]);
  // `/` is the advisor's work list too, so the menu entry stays lit there.
  // `/profiles` is the drill-down of the learning overview.
  const home = role === 'advisor' && pathname === '/' ? '/priority-list' : pathname;
  const current = role === 'advisor' && pathname === '/profiles' ? '/overview' : home;

  return (
    <div className={styles.shell}>
      <a href="#main-content" className={styles.skipLink}>
        Bỏ qua điều hướng
      </a>
      <aside
        className={open ? `${styles.sidebar} ${styles.open}` : styles.sidebar}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setOpen(false);
        }}
      >
        <div className={styles.brandRow}>
          <NavLink to="/" className={styles.brand}>
            <AcademicMark />
            <span>LearnGuard</span>
          </NavLink>
          <button
            type="button"
            className={styles.menuButton}
            aria-expanded={open}
            aria-controls="app-menu"
            aria-label={open ? 'Đóng menu' : 'Mở menu'}
            onClick={() => setOpen((v) => !v)}
          >
            <Icon name={open ? 'close' : 'menu'} size={22} />
          </button>
        </div>
        <div id="app-menu" className={styles.menu}>
          <nav aria-label="Điều hướng chính" className={styles.nav}>
            {NAV[role].map((entry) => (
              <NavLink
                key={entry.to}
                to={entry.to}
                end={entry.end}
                aria-current={current === entry.to ? 'page' : undefined}
                className={({ isActive }) => `${styles.navLink} ${isActive || current === entry.to ? styles.active : ''}`}
              >
                <Icon name={entry.icon} />
                {entry.label}
              </NavLink>
            ))}
          </nav>
          <div className={styles.account}>
            <p className={styles.userName}>{displayName}</p>
            <p className={styles.userRole}>{roleLabel[role]}</p>
            <button type="button" className={styles.logout} onClick={onLogout}>
              <Icon name="logout" />
              Đăng xuất
            </button>
          </div>
        </div>
      </aside>
      <main id="main-content" tabIndex={-1} className={styles.content}>
        {import.meta.env.VITE_USE_MOCK === 'true' && <p className={styles.demo}>Dữ liệu minh họa (mock)</p>}
        {children}
        <footer className={styles.demo}>{provenanceText(role, provenance)}</footer>
      </main>
    </div>
  );
}
