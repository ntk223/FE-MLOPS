import { useEffect, useRef, useState } from 'react';
import type { FormEvent, ReactElement } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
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
    } else if (password.length < 6) {
      errors.password = 'Mật khẩu phải có ít nhất 6 ký tự.';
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
      return;
    }

    submittingRef.current = true;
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


        </div>
      </div>
    </div>
  );
}
