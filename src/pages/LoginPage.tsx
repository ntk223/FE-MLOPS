import { useState } from 'react';
import type { FormEvent, ReactElement } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import type { ApiError } from '../contracts/api';
import { Button, TextField } from '../components/ui';
import { consumeAuthNotice, readSession } from '../utils/session';
import styles from './LoginPage.module.css';

export interface LoginPageProps {
  /** Performs the login request; throws a structured ApiError on failure. */
  onSubmit: (email: string, password: string) => Promise<void>;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface FormErrors {
  email?: string;
  password?: string;
}

type SubmitError = Pick<ApiError, 'code' | 'message'>;

function isApiErrorLike(value: unknown): value is SubmitError {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  return typeof (value as Record<string, unknown>).code === 'string';
}

function readLocationMessage(state: unknown): string | null {
  if (typeof state !== 'object' || state === null) {
    return null;
  }
  const msg = (state as Record<string, unknown>)['message'];
  return typeof msg === 'string' && msg.trim().length > 0 ? msg : null;
}

function mapLoginError(error: unknown): string {
  if (!isApiErrorLike(error)) {
    return 'Không thể đăng nhập. Vui lòng thử lại.';
  }
  if (error.code === 'INVALID_CREDENTIALS') {
    return 'Email hoặc mật khẩu không đúng.';
  }
  if (error.code === 'TOO_MANY_ATTEMPTS') {
    return 'Quá nhiều lần đăng nhập thất bại. Vui lòng thử lại sau.';
  }
  if (error.code === 'NETWORK_ERROR') {
    return 'Không kết nối được máy chủ xác thực. Vui lòng kiểm tra kết nối và thử lại.';
  }
  return 'Không thể đăng nhập. Vui lòng thử lại.';
}

const DEMO_ACCOUNTS = [
  { role: 'Cố vấn', email: 'advisor@learnguard.vn', password: 'advisor123' },
  { role: 'Quản trị', email: 'admin@learnguard.vn', password: 'admin123' },
];

export function LoginPage({ onSubmit }: LoginPageProps): ReactElement {
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<FormErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(
    () => consumeAuthNotice() ?? readLocationMessage(location.state),
  );
  const [submitting, setSubmitting] = useState(false);

  const useMockAuth = import.meta.env.VITE_USE_MOCK_AUTH === 'true';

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
    } else if (password.length < 6) {
      errors.password = 'Mật khẩu phải có ít nhất 6 ký tự.';
    }
    return errors;
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (submitting) {
      return;
    }
    setSubmitError(null);

    const errors = validate();
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      return;
    }

    setSubmitting(true);
    onSubmit(email.trim(), password)
      .then(() => {
        // Về trang chủ theo vai: Quản trị → Tổng quan, Cố vấn → Hàng đợi.
        const session = readSession();
        navigate(session?.role === 'admin' ? '/overview' : '/', { replace: true });
      })
      .catch((error: unknown) => {
        setSubmitError(mapLoginError(error));
      })
      .finally(() => {
        setSubmitting(false);
      });
  }

  return (
    <div className={styles.page}>
      <div className={styles.grid} aria-hidden="true" />
      <div className={styles.layout}>
        <aside className={styles.hero}>
          <div className={styles.heroBrand}>
            <span className={styles.heroMark} aria-hidden="true" />
            <span className={styles.heroName}>
              Learn<span>Guard</span>
            </span>
          </div>
          <p className={styles.heroTagline}>
            Nền tảng MLOps hỗ trợ phát hiện sớm sinh viên có nguy cơ không hoàn
            thành học phần.
          </p>
          <ul className={styles.heroValues}>
            <li>Chấm điểm rủi ro tự động theo kỳ học</li>
            <li>Giải thích SHAP — tín hiệu đóng góp minh bạch</li>
            <li>Brief LLM hỗ trợ cố vấn học tập</li>
            <li>Đánh giá tự động 3 gates (data / ml / llm)</li>
          </ul>
          <p className={styles.heroFoot}>
            Điểm nguy cơ là đầu vào tham khảo — không phải kết luận.
          </p>
        </aside>

        <div className={styles.card}>
          <header className={styles.header}>
            <div className={styles.brand}>
              <span className={styles.logo} aria-hidden="true">
                LG
              </span>
              <h1 className={styles.title}>
                Learn<span className={styles.titleAccent}>Guard</span>
              </h1>
            </div>
            <p className={styles.tagline}>
              Hỗ trợ phát hiện sớm sinh viên có nguy cơ không hoàn thành học phần
            </p>
          </header>

        {submitError !== null ? (
          <p className={styles.formError} role="alert">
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
              type="password"
              autoComplete="current-password"
              placeholder="••••••••"
              value={password}
              error={fieldErrors.password}
              disabled={submitting}
              onChange={(event) => setPassword(event.target.value)}
            />
            <Button type="submit" loading={submitting} className={styles.submitButton}>
              {submitting ? 'Đang đăng nhập…' : 'Đăng nhập'}
            </Button>
          </div>
        </form>

        {useMockAuth ? (
          <aside className={styles.demoBox}>
            <p className={styles.demoTitle}>
              <svg
                width="12"
                height="12"
                viewBox="0 0 16 16"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M8 1.5l1.7 3.9 4.3.4-3.2 2.8 1 4.2L8 10.6l-3.8 2.2 1-4.2L2 5.8l4.3-.4L8 1.5z"
                  stroke="currentColor"
                  strokeWidth="1.3"
                  strokeLinejoin="round"
                />
              </svg>
              Tài khoản demo (chế độ mock)
            </p>
            <ul className={styles.demoList}>
              {DEMO_ACCOUNTS.map((account) => (
                <li key={account.email} className={styles.demoItem}>
                  <span className={styles.demoRole}>{account.role}</span>
                  <span className={styles.demoCreds}>
                    <code className={styles.demoCode}>{account.email}</code>
                    <code className={styles.demoCode}>{account.password}</code>
                  </span>
                </li>
              ))}
            </ul>
            <p className={styles.demoHint}>
              Cố vấn: hàng đợi &amp; hồ sơ sinh viên · Quản trị: đánh giá hệ
              thống &amp; nhật ký
            </p>
          </aside>
        ) : null}
        </div>
      </div>
    </div>
  );
}
