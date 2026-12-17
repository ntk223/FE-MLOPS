import { useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import { BrowserRouter, Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { apiClient } from './api';
import { AppShell } from './components/layout/AppShell';
import { EmptyState } from './components/ui';
import ui from './components/ui/ui.module.css';
import { AdvisorDashboardPage } from './pages/AdvisorDashboardPage';
import { AdvisorOverviewPage } from './pages/AdvisorOverviewPage';
import { DemoControlPage } from './pages/DemoControlPage';
import { AuditPage } from './pages/AuditPage';
import { EvaluationsPage } from './pages/EvaluationsPage';
import { LoginPage } from './pages/LoginPage';
import { OverviewPage } from './pages/OverviewPage';
import { StudentDetailPage } from './pages/StudentDetailPage';
import { FollowUpsPage } from './pages/AdvisorWorkPage';
import { BoardPage } from './pages/BoardPage';
import { CoveragePage } from './pages/CoveragePage';
import { SupportProfilePage } from './pages/SupportProfilePage';
import { MyStudentsPage } from './pages/MyStudentsPage';
import { AssignmentsPage } from './pages/AssignmentsPage';
import { AboutPage } from './pages/AboutPage';
import { FeedbackPage } from './pages/FeedbackPage';
import { ModelQualityPage } from './pages/ModelQualityPage';
import { StreamPage } from './pages/StreamPage';
import { AuthService } from './features/auth/auth-service';
import type { UserRole } from './contracts/api';
import { clearSession, readSession } from './utils/session';

const authService = new AuthService(apiClient);
let startup: Promise<void> | undefined;

/** Trang chủ mặc định theo vai — dùng cho nút "Về trang chủ" và redirect. */
function roleHome(role: UserRole): string {
  if (role === 'manager') return '/coverage';
  return '/overview';
}

/** Redirects to /login when no valid session is stored. */
function RequireAuth({ children }: { children: ReactElement }): ReactElement {
  const [, refresh] = useState(0);
  useEffect(() => {
    const expired = () => refresh((v) => v + 1);
    window.addEventListener('learnguard-session-expired', expired);
    return () => window.removeEventListener('learnguard-session-expired', expired);
  }, []);
  const session = readSession();
  const location = useLocation();
  if (session === null) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  return children;
}

/**
 * Trang "Không có quyền truy cập" — hiển thị khi vai không được phép vào
 * route (vd. Cố vấn mở trực tiếp /evaluations hoặc /audit).
 */
function ForbiddenPage({ role }: { role: UserRole }): ReactElement {
  return (
    <EmptyState
      title="Không có quyền truy cập"
      description="Vai trò của bạn không được phép xem trang này."
      action={
        <Link className={ui.linkButton} to={roleHome(role)}>
          Về trang chủ
        </Link>
      }
    />
  );
}

/**
 * Route guard theo vai: vai không nằm trong `allow` → trang thông báo
 * thay vì render nội dung (đỡ bắt redirect vòng khi gõ URL trực tiếp).
 */
function RequireRole({ allow, children }: { allow: UserRole[]; children: ReactElement }): ReactElement {
  const session = readSession();
  if (session === null) {
    return <Navigate to="/login" replace />;
  }
  if (!allow.includes(session.role)) {
    return <ForbiddenPage role={session.role} />;
  }
  return children;
}

/** Wraps guarded pages in the shell with logout handling. */
function AuthedShell({ children }: { children: ReactElement }): ReactElement {
  const session = readSession();
  if (session === null) {
    return <Navigate to="/login" replace />;
  }
  return (
    <AppShell
      displayName={session.displayName}
      role={session.role}
      onLogout={() => {
        clearSession();
        window.location.assign('/login');
      }}
    >
      {children}
    </AppShell>
  );
}

/**
 * Trang chủ `/`: hàng đợi — cả Cố vấn lẫn Quản trị đều xem được
 * (Quản trị cần thấy thống kê sinh viên để theo dõi tổng thể).
 */
function RoleHome(): ReactElement {
  const role = readSession()?.role;
  if (role === 'manager') return <Navigate to="/coverage" replace />;
  return role === 'advisor' ? <BoardPage /> : <AdvisorDashboardPage />;
}

/** /overview: the system view for admins, the learning overview for advisors. */
function OverviewRoute(): ReactElement {
  const session = readSession();
  return (
    <RequireAuth>
      <AuthedShell>
        <RequireRole allow={['admin', 'advisor']}>{session?.role === 'admin' ? <OverviewPage /> : <AdvisorOverviewPage />}</RequireRole>
      </AuthedShell>
    </RequireAuth>
  );
}

/**
 * A component, not an inline ternary in AppRoutes: AppRoutes does not render
 * again after login, so the role has to be read when the profile opens.
 */
export function ProfileRoute(): ReactElement {
  return readSession()?.role === 'advisor' ? <SupportProfilePage /> : <StudentDetailPage />;
}

export function App(): ReactElement {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    startup ??= authService.restoreSession().catch(() => undefined);
    void startup.then(() => setReady(true));
  }, []);
  if (!ready)
    return (
      <p role="status" className={`${ui.page} ${ui.loading}`}>
        Đang xác thực phiên đăng nhập…
      </p>
    );
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}

export function AppRoutes(): ReactElement {
  return (
    <Routes>
      <Route
        path="/login"
        element={
          <LoginPage
            onSubmit={(email, password) => {
              const login = authService.login({ email, password });
              return login.then(() => undefined);
            }}
          />
        }
      />
      <Route
        path="/"
        element={
          <RequireAuth>
            <AuthedShell>
              <RoleHome />
            </AuthedShell>
          </RequireAuth>
        }
      />
      <Route path="/overview" element={<OverviewRoute />} />
      <Route
        path="/profiles"
        element={
          <RequireAuth>
            <AuthedShell>
              <RequireRole allow={['admin', 'advisor']}>
                <AdvisorDashboardPage />
              </RequireRole>
            </AuthedShell>
          </RequireAuth>
        }
      />
      {/* Demo rehearsal controls: local development only, outside the business shell. */}
      {import.meta.env.DEV && ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname) && (
        <Route
          path="/demo-control"
          element={
            <RequireAuth>
              <RequireRole allow={['admin']}>
                <DemoControlPage />
              </RequireRole>
            </RequireAuth>
          }
        />
      )}
      <Route
        path="/evaluations"
        element={
          <RequireAuth>
            <AuthedShell>
              <RequireRole allow={['admin']}>
                <EvaluationsPage />
              </RequireRole>
            </AuthedShell>
          </RequireAuth>
        }
      />
      <Route
        path="/audit"
        element={
          <RequireAuth>
            <AuthedShell>
              <RequireRole allow={['admin']}>
                <AuditPage />
              </RequireRole>
            </AuthedShell>
          </RequireAuth>
        }
      />
      <Route
        path="/priority-list"
        element={
          <RequireAuth>
            <AuthedShell>
              <RequireRole allow={['advisor']}>
                <BoardPage />
              </RequireRole>
            </AuthedShell>
          </RequireAuth>
        }
      />
      <Route
        path="/follow-ups"
        element={
          <RequireAuth>
            <AuthedShell>
              <RequireRole allow={['advisor']}>
                <FollowUpsPage />
              </RequireRole>
            </AuthedShell>
          </RequireAuth>
        }
      />
      <Route
        path="/my-students"
        element={
          <RequireAuth>
            <AuthedShell>
              <RequireRole allow={['advisor']}>
                <MyStudentsPage />
              </RequireRole>
            </AuthedShell>
          </RequireAuth>
        }
      />
      <Route
        path="/students"
        element={
          <RequireAuth>
            <AuthedShell>
              <RequireRole allow={['advisor']}>
                <MyStudentsPage />
              </RequireRole>
            </AuthedShell>
          </RequireAuth>
        }
      />
      <Route
        path="/assignments"
        element={
          <RequireAuth>
            <AuthedShell>
              <RequireRole allow={['admin']}>
                <AssignmentsPage />
              </RequireRole>
            </AuthedShell>
          </RequireAuth>
        }
      />
      <Route
        path="/coverage"
        element={
          <RequireAuth>
            <AuthedShell>
              <RequireRole allow={['manager', 'admin']}>
                <CoveragePage />
              </RequireRole>
            </AuthedShell>
          </RequireAuth>
        }
      />
      <Route
        path="/feedback"
        element={
          <RequireAuth>
            <AuthedShell>
              <RequireRole allow={['admin']}>
                <FeedbackPage />
              </RequireRole>
            </AuthedShell>
          </RequireAuth>
        }
      />
      <Route
        path="/model-quality"
        element={
          <RequireAuth>
            <AuthedShell>
              <RequireRole allow={['admin']}>
                <ModelQualityPage />
              </RequireRole>
            </AuthedShell>
          </RequireAuth>
        }
      />
      <Route
        path="/stream"
        element={
          <RequireAuth>
            <AuthedShell>
              <RequireRole allow={['admin']}>
                <StreamPage />
              </RequireRole>
            </AuthedShell>
          </RequireAuth>
        }
      />
      <Route
        path="/about"
        element={
          <RequireAuth>
            <AuthedShell>
              <RequireRole allow={['advisor', 'manager', 'admin']}>
                <AboutPage />
              </RequireRole>
            </AuthedShell>
          </RequireAuth>
        }
      />
      <Route
        path="/predictions/:codeModule/:codePresentation/:studentKey"
        element={
          <RequireAuth>
            <AuthedShell>
              <RequireRole allow={['admin', 'advisor']}>
                <ProfileRoute />
              </RequireRole>
            </AuthedShell>
          </RequireAuth>
        }
      />
      {/* Legacy route — redirect to the canonical predictions list. */}
      <Route path="/students/:id" element={<Navigate to="/" replace />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
