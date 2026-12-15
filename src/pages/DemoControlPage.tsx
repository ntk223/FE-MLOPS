import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../components/ui';
import { requestDemoState } from '../features/demo/demo-control';
import type { DemoChange, DemoState, LlmFault } from '../features/demo/demo-control';
import styles from './DemoControlPage.module.css';

const modes: Array<{ value: LlmFault; title: string; detail: string }> = [
  { value: 'off', title: 'Bình thường', detail: 'Dùng lại cấu hình LLM gốc.' },
  { value: 'timeout', title: 'Quá thời gian chờ', detail: 'Tóm tắt chuyển sang bản dự phòng.' },
  { value: 'invalid', title: 'Phản hồi hỏng', detail: 'Kiểm tra loại bỏ phản hồi sai định dạng.' },
  { value: 'uncited', title: 'Dẫn chứng không hợp lệ', detail: 'Kiểm tra cảnh báo và lọc lý do sai nguồn.' },
];

export function DemoControlPage() {
  const [state, setState] = useState<DemoState | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [duration, setDuration] = useState(300);
  const [now, setNow] = useState(Date.now());
  const [events, setEvents] = useState<string[]>([]);
  const pending = useRef(false);
  const mounted = useRef(true);
  const sequence = useRef(0);
  const mock = import.meta.env.VITE_USE_MOCK === 'true' || import.meta.env.VITE_USE_MOCK_AUTH === 'true';
  const refresh = useCallback(async () => {
    if (pending.current || mock) return;
    const request = ++sequence.current;
    try {
      const next = await requestDemoState();
      if (mounted.current && request === sequence.current) {
        setState(next);
        setNow(Date.now());
        setError('');
      }
    } catch (cause) {
      if (mounted.current && request === sequence.current) {
        setState(null);
        setError(cause instanceof Error ? cause.message : 'Không đọc được trạng thái.');
      }
    }
  }, [mock]);
  useEffect(() => {
    mounted.current = true;
    void refresh();
    const poll = window.setInterval(() => void refresh(), 2000);
    const clock = window.setInterval(() => setNow(Date.now()), 1000);
    return () => {
      mounted.current = false;
      window.clearInterval(poll);
      window.clearInterval(clock);
    };
  }, [refresh]);
  async function change(value: DemoChange | 'reset', label: string) {
    if (pending.current) return;
    pending.current = true;
    ++sequence.current;
    setBusy(true);
    try {
      const next = await requestDemoState(value === 'reset' ? value : { ...value, duration_seconds: duration });
      setState(next);
      setNow(Date.now());
      setError('');
      setEvents((old) => [`${new Date().toLocaleTimeString('vi-VN')} · ${label}`, ...old].slice(0, 8));
    } catch (cause) {
      setState(null);
      setError(cause instanceof Error ? cause.message : 'Thao tác thất bại.');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  const remaining = state?.expires_at ? Math.max(0, Math.ceil((Date.parse(state.expires_at) - now) / 1000)) : 0;
  const active = state && (state.api_outage || state.llm_mode !== 'off');
  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div>
          <p className={styles.eyebrow}>LEARNGUARD · PHÒNG ĐIỀU KHIỂN LOCAL</p>
          <h1>Điều khiển buổi demo</h1>
          <p>Mở trang này ở màn hình phụ. Các nút tác động tới backend local đang dùng chung.</p>
        </div>
        <Link to="/">Về ứng dụng ↗</Link>
      </header>
      <section className={`${styles.status} ${active ? styles.warning : ''}`} aria-live="polite">
        <div>
          <strong>{state ? (active ? 'Đang diễn tập lỗi' : 'Hệ thống ở chế độ bình thường') : 'Chưa xác nhận trạng thái backend'}</strong>
          <p>
            {state
              ? active
                ? `Tự khôi phục sau ${remaining} giây · Áp dụng với yêu cầu mới`
                : 'Không có lỗi nào được bật từ trang điều khiển.'
              : 'Trạng thái chỉ được xác nhận khi backend phản hồi.'}
          </p>
        </div>
        <Button variant="primary" loading={busy} disabled={mock} onClick={() => void change('reset', 'Khôi phục tất cả')}>
          Khôi phục tất cả
        </Button>
      </section>
      {mock && (
        <p className={styles.error} role="alert">
          Trang điều khiển cần API và đăng nhập thật. Tắt VITE_USE_MOCK và VITE_USE_MOCK_AUTH, rồi khởi động lại frontend.
        </p>
      )}
      {error && (
        <div className={styles.error} role="alert">
          {error}{' '}
          <Button variant="secondary" onClick={() => void refresh()}>
            Kết nối lại
          </Button>
        </div>
      )}
      <div className={styles.settings}>
        <label htmlFor="fault-duration">Thời gian tự khôi phục</label>
        <select id="fault-duration" value={duration} onChange={(event) => setDuration(Number(event.target.value))}>
          <option value={60}>1 phút</option>
          <option value={180}>3 phút</option>
          <option value={300}>5 phút</option>
          <option value={600}>10 phút</option>
        </select>
        <span>Mỗi lần bật/tắt sẽ cập nhật thời hạn chung.</span>
      </div>
      <div className={styles.grid}>
        <section className={styles.card}>
          <p className={styles.eyebrow}>01 · AI FAILURE</p>
          <h2>Lỗi LLM</h2>
          <p>Chọn một chế độ, sau đó tạo lại tóm tắt hoặc gửi tin nhắn mới ở hồ sơ có dự đoán.</p>
          <div className={styles.modes}>
            {modes.map((mode) => (
              <button
                key={mode.value}
                className={`${styles.mode} ${state?.llm_mode === mode.value ? styles.selected : ''}`}
                aria-pressed={state?.llm_mode === mode.value}
                disabled={busy || !state || mock}
                onClick={() => void change({ llm_mode: mode.value }, `LLM: ${mode.title}`)}
              >
                <strong>{mode.title}</strong>
                <span>{mode.detail}</span>
              </button>
            ))}
          </div>
          <p className={styles.note}>
            Khi bật lỗi, không gọi nhà cung cấp LLM thật. Hồ sơ thiếu dữ liệu hoặc cần xét thủ công vẫn bị chặn trước LLM.
          </p>
        </section>
        <section className={styles.card}>
          <p className={styles.eyebrow}>02 · SYSTEM FAILURE / RECOVERY</p>
          <h2>API không khả dụng</h2>
          <p>Yêu cầu nghiệp vụ trả HTTP 503. Đăng nhập và trang điều khiển vẫn hoạt động để bạn khôi phục ngay.</p>
          <div className={`${styles.apiState} ${state?.api_outage ? styles.warning : ''}`}>
            <span>
              {!state ? 'Chưa rõ trạng thái' : state.api_outage ? 'API nghiệp vụ đang trả lỗi 503' : 'API nghiệp vụ hoạt động bình thường'}
            </span>
          </div>
          <Button
            variant={state?.api_outage ? 'primary' : 'danger'}
            disabled={busy || !state || mock}
            onClick={() => void change({ api_outage: !state?.api_outage }, state?.api_outage ? 'Khôi phục API' : 'Bật lỗi API 503')}
          >
            {state?.api_outage ? 'Khôi phục API' : 'Bật lỗi API 503'}
          </Button>
          <ol className={styles.steps}>
            <li>Bật lỗi ở màn hình này.</li>
            <li>Ở ứng dụng, bấm Tải lại hoặc đổi bộ lọc.</li>
            <li>Bấm Khôi phục API rồi thử lại trên ứng dụng.</li>
          </ol>
          <p className={styles.note}>
            Đây là chèn lỗi HTTP có kiểm soát, không dừng tiến trình backend hay cơ sở dữ liệu. Không gọi là mô phỏng crash tiến trình.
          </p>
        </section>
      </div>
      <section className={styles.footer}>
        <div>
          <h2>Thao tác vừa thực hiện</h2>
          <ul aria-live="polite">
            {events.length ? events.map((event, i) => <li key={`${i}-${event}`}>{event}</li>) : <li>Chưa có thao tác trong tab này.</li>}
          </ul>
        </div>
        <div>
          <h2>Ghi chú khi quay</h2>
          <p>
            Cùng backend: cửa sổ chính dùng tài khoản cố vấn, cửa sổ điều khiển dùng quản trị. Lỗi chỉ nằm trong bộ nhớ một tiến trình, tự
            hết hạn hoặc mất khi backend khởi động lại. Yêu cầu đang chạy và nội dung cũ không bị thay đổi.
          </p>
        </div>
      </section>
    </main>
  );
}
