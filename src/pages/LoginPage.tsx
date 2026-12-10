import { useEffect, useRef, useState } from 'react';
import type { FormEvent, ReactElement } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AcademicMark } from '../components/brand/AcademicMark';
import { Button, TextField } from '../components/ui';
import { consumeAuthNotice, readSession } from '../utils/session';
import styles from './LoginPage.module.css';
import { mapLoginError } from '../features/auth/login-error';

export interface LoginPageProps {
  /** Performs the login request; throws a structured ApiError on failure. */
  onSubmit: (email: string, password: string) => Promise<void>;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface FormErrors {
  email?: string;
  password?: string;
}

function readLocationMessage(state: unknown): string | null {
  if (typeof state !== 'object' || state === null) {
    return null;
  }
  const msg = (state as Record<string, unknown>)['message'];
  return typeof msg === 'string' && msg.trim().length > 0 ? msg : null;
}

export function LoginPage({ onSubmit }: LoginPageProps): ReactElement {
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FormErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(
    () => consumeAuthNotice() ?? readLocationMessage(location.state),
  );
  const [submitting, setSubmitting] = useState(false);

  const errorRef = useRef<HTMLParagraphElement>(null);
  const submittingRef = useRef(false);
  useEffect(() => { if (submitError) errorRef.current?.focus(); }, [submitError]);

  function validate(): FormErrors {
    const errors: FormErrors = {};
    const trimmedEmail = email.trim();
    if (trimmedEmail.length === 0) {
      errors.email = 'Vui lòng nhập email.';
    } else if (!EMAIL_PATTERN.test(trimmedEmail)) {
      errors.email = 'Email không đúng định dạng.';
    }
    if (password.length === 0) {
      errors.password = 'Vui lòng nhập mật khẩu.';
    }
    return errors;
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (submittingRef.current) {
      return;
    }
    setSubmitError(null);

    const errors = validate();
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      document.getElementById(errors.email ? 'login-email' : 'login-password')?.focus();
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    onSubmit(email.trim(), password)
      .then(() => {
        // Về trang chủ theo vai: Quản trị → Tổng quan, Cố vấn → Hàng đợi.
        const session = readSession();
        const from = location.state && typeof location.state === 'object' ? (location.state as { from?: unknown }).from : null;
        const destination = import.meta.env.DEV && session?.role === 'admin' && from === '/demo-control'
          ? '/demo-control' : session?.role === 'admin' ? '/overview' : '/';
        navigate(destination, { replace: true });
      })
      .catch((error: unknown) => {
        setSubmitError(mapLoginError(error));
      })
      .finally(() => {
        submittingRef.current = false;
        setSubmitting(false);
      });
  }

  return (
    <div className={styles.page}>
      <div className={styles.grid} aria-hidden="true" />
      <div className={styles.layout}>
        <aside className={styles.hero}>
          <div className={styles.heroBrand}>
            <AcademicMark className={styles.heroAcademicMark} />
            <span className={styles.heroName}>
              Learn<span>Guard</span>
            </span>
          </div>
          <div className={styles.heroIntro}>
            <p className={styles.heroEyebrow}>Không gian cố vấn học tập</p>
            <h2 className={styles.heroHeadline}>Thấu hiểu dữ liệu.<br />Đồng hành cùng sinh viên.</h2>
            <p className={styles.heroTagline}>Mỗi tín hiệu học tập là một cơ hội để lắng nghe và hỗ trợ kịp thời.</p>
          </div>
          <ul className={styles.heroValues}>
            <li>Theo dõi hành trình học tập</li>
            <li>Nhận diện hồ sơ cần quan tâm</li>
            <li>Đối chiếu dữ liệu và bằng chứng</li>
            <li>Ghi nhận nhận định của cố vấn</li>
          </ul>
          <p className={styles.heroFoot}>
            Điểm nguy cơ là đầu vào tham khảo — không phải kết luận.
          </p>
        </aside>

        <div className={styles.card}>
          <header className={styles.header}>
            <p className={styles.formKicker}><AcademicMark className={styles.formMark} /> LearnGuard · Cổng cố vấn</p>
            <div className={styles.brand}>
              <h1 className={styles.title}>Chào mừng trở lại</h1>
            </div>
            <p className={styles.tagline}>
              Đăng nhập để tiếp tục công việc cố vấn và hỗ trợ sinh viên.
            </p>
          </header>

        {submitError !== null ? (
          <p ref={errorRef} tabIndex={-1} className={styles.formError} role="alert">
            {submitError}
          </p>
        ) : null}

        <form onSubmit={handleSubmit} noValidate>
          <div className={styles.fieldStack}>
            <TextField
              id="login-email"
              label="Email"
              type="email"
              autoComplete="email"
              placeholder="ten@learnguard.vn"
              value={email}
              error={fieldErrors.email}
              disabled={submitting}
              onChange={(event) => setEmail(event.target.value)}
            />
            <TextField
              id="login-password"
              label="Mật khẩu"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              placeholder="••••••••"
              value={password}
              error={fieldErrors.password}
              disabled={submitting}
              onChange={(event) => setPassword(event.target.value)}
            />
            <label className={styles.passwordToggle}>
              <input type="checkbox" checked={showPassword} onChange={(event) => setShowPassword(event.target.checked)} />
              Hiện mật khẩu
            </label>
            <Button type="submit" loading={submitting} className={styles.submitButton}>
              {submitting ? 'Đang đăng nhập…' : 'Đăng nhập'}
            </Button>
          </div>
        </form>


        </div>
      </div>
    </div>
  );
}
