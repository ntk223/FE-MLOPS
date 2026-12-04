import type { ReactElement, ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import type { UserRole } from '../../contracts/api';
import { AcademicMark, WorkspaceIcon } from '../brand/AcademicMark';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import styles from './AppShell.module.css';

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
};

/** Màu badge phân biệt vai: Cố vấn indigo-soft · Quản trị success-soft. */
const roleBadgeColor: Record<UserRole, 'primary' | 'success'> = {
  advisor: 'primary',
  admin: 'success',
};

/** Một link nav — chỉ hiển thị cho đúng vai. */
interface NavEntry {
  to: string;
  label: string;
  end: boolean;
  icon: 'overview' | 'students' | 'quality' | 'history';
  /** undefined = hiển thị cho mọi vai. */
  roles?: UserRole[];
}

const NAV_ENTRIES: NavEntry[] = [
  {
    to: '/overview',
    label: 'Tổng quan',
    icon: 'overview',
    end: false,
    roles: ['admin', 'advisor'],
  },
  { to: '/', icon: 'students', label: 'Hồ sơ học tập', end: true, roles: ['admin', 'advisor'] },
  { to: '/evaluations', icon: 'quality', label: 'Đánh giá tự động', end: false, roles: ['admin'] },
  { to: '/audit', icon: 'history', label: 'Nhật ký hệ thống', end: false, roles: ['admin'] },
];

export function AppShell({
  children,
  displayName,
  role,
  onLogout,
}: AppShellProps): ReactElement {
  const visibleLinks = NAV_ENTRIES.filter(
    (entry) => entry.roles === undefined || entry.roles.includes(role),
  );

  return (
    <div className={styles.shell}>
      <a href="#main-content" className={styles.skipLink}>Bỏ qua điều hướng</a>
      <aside className={styles.sidebar}>
        <NavLink to="/" className={styles.logo}>
          <AcademicMark className={styles.academicMark} />
          <span className={styles.brandText}>
            <span className={styles.wordmark}>Learn<span className={styles.logoAccent}>Guard</span></span>
            <span className={styles.brandSubtitle}>Đồng hành cùng người học</span>
          </span>
        </NavLink>

        <nav className={styles.nav} aria-label="Điều hướng chính">
          {visibleLinks.map((entry) => (
            <NavLink
              key={entry.to}
              to={entry.to}
              end={entry.end}
              className={({ isActive }) =>
                `${styles.navLink} ${isActive ? styles.navLinkActive : ''}`
              }
            >
              <WorkspaceIcon name={entry.icon} />
              {entry.label}
            </NavLink>
          ))}

        </nav>

        <p className={styles.sidebarNote}>Dữ liệu để thấu hiểu.<br />Cố vấn để đồng hành.</p>
        <div className={styles.sidebarFooter}>
          <div className={styles.userInfo}>
            <span className={styles.userName}>{displayName}</span>
            <Badge color={roleBadgeColor[role]}>{roleLabel[role]}</Badge>
          </div>
          <Button variant="secondary" onClick={onLogout}>
            Đăng xuất
          </Button>
        </div>
      </aside>
      <main id="main-content" tabIndex={-1} className={styles.content}>
        <div className={styles.workspaceBar}><span>Cổng cố vấn học tập</span><span>Quan sát · Thấu hiểu · Hỗ trợ</span></div>
        {children}
      </main>
    </div>
  );
}
