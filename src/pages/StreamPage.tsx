import { useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import { Button, PageHeader, Panel, Table } from '../components/ui';
import { Dialog } from '../components/ui/Dialog';
import { LoadError } from '../components/ui/LoadError';
import ui from '../components/ui/ui.module.css';
import {
  ACTION_LABELS,
  STREAM_POLL_MS,
  actionLabel,
  activeCommand,
  commandError,
  commandStatusLabel,
  driftLabel,
  runStatusLabel,
} from '../features/admin/stream';
import type { StreamAction, StreamState } from '../features/admin/stream';
import { pollTrajectory } from '../features/advisor/trajectory';
import { workApi } from '../features/advisor/work-api';

const time = (iso: string | null): string => (iso ? new Date(iso).toLocaleString('vi-VN') : '—');
const count = (value: number): string => value.toLocaleString('vi-VN');

interface Bar {
  key: number;
  label: string;
  value: number;
  text: string;
  alert?: boolean;
}

/** One measure as bars; the tallest bar fills the height. */
function Bars({ title, bars }: { title: string; bars: Bar[] }): ReactElement {
  const max = Math.max(0, ...bars.map((bar) => bar.value)) || 1;
  const slot = 640 / Math.max(bars.length, 1);
  const every = Math.ceil(bars.length / 8) || 1;
  return (
    <div className={ui.stackTight}>
      <h3>{title}</h3>
      <svg viewBox="0 0 640 140" width="100%" role="img" aria-label={`${title}. ${bars.map((b) => `${b.label}: ${b.text}`).join('; ')}`}>
        <line x1="0" x2="640" y1="120" y2="120" stroke="var(--color-border-strong)" />
        {bars.map((bar, index) => {
          const height = (bar.value / max) * 112;
          return (
            <g key={bar.key}>
              <rect
                x={index * slot + slot * 0.15}
                y={120 - height}
                width={Math.min(slot * 0.7, 48)}
                height={height}
                fill={bar.alert ? 'var(--color-danger)' : 'var(--color-primary)'}
              >
                <title>{`${bar.label}: ${bar.text}`}</title>
              </rect>
              {index % every === 0 && (
                <text x={index * slot + slot * 0.15} y="136" fontSize="12" fill="var(--color-text-muted)">
                  {bar.label}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <span className={ui.meta}>Cao nhất: {bars.find((bar) => bar.value === max)?.text ?? '0'}</span>
    </div>
  );
}

export function StreamView({
  data,
  blocked,
  onCommand,
}: {
  data: StreamState;
  blocked: boolean;
  onCommand: (action: StreamAction) => void;
}): ReactElement {
  const running = activeCommand(data);
  const disabled = blocked || !data.service_online || running !== undefined;
  const days = [...data.days].sort((a, b) => a.sim_day - b.sim_day);
  const runs = [...data.runs].sort((a, b) => a.cutoff_day - b.cutoff_day);
  const dayBars = (value: (day: StreamState['days'][number]) => number): Bar[] =>
    days.map((day) => ({ key: day.sim_day, label: `Ngày ${day.sim_day}`, value: value(day), text: count(value(day)) }));
  const quarantined = runs.filter((run) => run.status === 'quarantined');
  return (
    <div className={ui.stack}>
      <Panel title="Trạng thái dịch vụ">
        <div className={ui.stack}>
          <div className={ui.inline}>
            <span className={`${ui.badge} ${data.service_online ? ui.ok : ui.danger}`}>
              {data.service_online ? 'Đang hoạt động' : 'Mất kết nối'}
            </span>
            <span className={ui.muted}>Ngày hiện tại: {data.current_day ?? '—'}</span>
          </div>
          <div className={ui.inline}>
            <Button disabled={disabled} onClick={() => onCommand('next_week')}>
              {ACTION_LABELS.next_week}
            </Button>
            <Button variant="secondary" disabled={disabled} onClick={() => onCommand('rescore')}>
              {ACTION_LABELS.rescore}
            </Button>
            <Button variant="ghost" disabled={disabled} onClick={() => onCommand('restore')}>
              {ACTION_LABELS.restore}
            </Button>
          </div>
          {running && (
            <p role="status" className={ui.loading}>
              {actionLabel(running.action)}: {commandStatusLabel(running.status).toLowerCase()}
              {running.message ? ` · ${running.message}` : ''}
            </p>
          )}
        </div>
      </Panel>

      <Panel title="Dữ liệu theo ngày">
        {days.length === 0 ? (
          <p className={ui.muted}>Chưa có dữ liệu theo ngày.</p>
        ) : (
          <div className={ui.stack}>
            <Bars title="Số sự kiện" bars={dayBars((day) => day.events)} />
            <Bars title="Lượt nhấp" bars={dayBars((day) => day.clicks)} />
            <Bars title="Sinh viên hoạt động" bars={dayBars((day) => day.active_students)} />
          </div>
        )}
      </Panel>

      <Panel title="Chấm điểm và độ lệch dữ liệu theo tuần">
        {runs.length === 0 ? (
          <p className={ui.muted}>Chưa có lần chấm điểm nào.</p>
        ) : (
          <div className={ui.stack}>
            {quarantined.length > 0 && (
              <p role="alert" className={`${ui.notice} ${ui.danger}`}>
                Kết quả bị cách ly: {quarantined.map((run) => `tuần ${run.sim_week}`).join(', ')}.
              </p>
            )}
            <Bars
              title="PSI lớn nhất"
              bars={runs.map((run) => ({
                key: run.cutoff_day,
                label: `Tuần ${run.sim_week}`,
                value: run.max_psi ?? 0,
                text: run.max_psi === null ? '—' : run.max_psi.toFixed(3),
                alert: run.status === 'quarantined',
              }))}
            />
            <Table caption="Kết quả chấm điểm theo tuần">
              <thead>
                <tr>
                  {['Tuần', 'Trạng thái', 'Đã chấm', 'Tăng nguy cơ', 'Giảm nguy cơ', 'Độ lệch', 'PSI', 'Hoàn tất'].map((title) => (
                    <th key={title} scope="col">
                      {title}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {runs.map((run) => (
                  <tr key={run.cutoff_day}>
                    <td>
                      {run.sim_week} (ngày {run.cutoff_day})
                    </td>
                    <td>
                      <span className={`${ui.badge} ${run.status === 'ok' ? ui.ok : ui.danger}`}>{runStatusLabel(run.status)}</span>
                    </td>
                    <td>{count(run.scored)}</td>
                    <td>{count(run.risk_up)}</td>
                    <td>{count(run.risk_down)}</td>
                    <td>{driftLabel(run.drift_decision)}</td>
                    <td>{run.max_psi === null ? '—' : run.max_psi.toFixed(3)}</td>
                    <td>{time(run.finished_at)}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </div>
        )}
      </Panel>

      <Panel title="Lệnh gần đây">
        {data.commands.length === 0 ? (
          <p className={ui.muted}>Chưa có lệnh nào.</p>
        ) : (
          <ul className={ui.plainList}>
            {data.commands.map((command) => (
              <li key={command.id}>
                {actionLabel(command.action)} · {commandStatusLabel(command.status)} · {time(command.finished_at ?? command.requested_at)}
                {command.message ? ` · ${command.message}` : ''}
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}

export function StreamPage(): ReactElement {
  const [data, setData] = useState<StreamState | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  useEffect(
    () =>
      pollTrajectory(
        workApi.stream,
        (next) => {
          setData(next);
          setError(null);
        },
        setError,
        STREAM_POLL_MS,
      ),
    [attempt],
  );

  async function send(action: StreamAction): Promise<void> {
    setSending(true);
    setFailed(null);
    try {
      await workApi.streamCommand(action);
    } catch (cause) {
      setFailed(commandError(cause));
    }
    // Read the new command before the buttons open again; a failure here is left to the poll.
    await workApi.stream().then(setData, setError);
    setAttempt((value) => value + 1);
    setSending(false);
  }

  return (
    <div className={ui.page}>
      <PageHeader title="Luồng dữ liệu" />
      {error ? <LoadError error={error} message="Không thể tải luồng dữ liệu." onRetry={() => setAttempt((v) => v + 1)} /> : null}
      {failed && (
        <p role="alert" className={`${ui.notice} ${ui.danger}`}>
          {failed}
        </p>
      )}
      {data ? (
        <StreamView
          data={data}
          blocked={sending || Boolean(error)}
          onCommand={(action) => (action === 'restore' ? setConfirming(true) : void send(action))}
        />
      ) : (
        !error && (
          <p className={ui.loading} role="status">
            Đang tải luồng dữ liệu…
          </p>
        )
      )}
      {confirming && (
        <Dialog title="Khôi phục về tuần 4?" onClose={() => setConfirming(false)}>
          <p>Dữ liệu và kết quả chấm điểm sau tuần 4 sẽ được đưa về trạng thái của tuần 4.</p>
          <div className={ui.inline}>
            <Button
              variant="danger"
              onClick={() => {
                setConfirming(false);
                void send('restore');
              }}
            >
              Khôi phục
            </Button>
            <Button variant="secondary" onClick={() => setConfirming(false)}>
              Huỷ
            </Button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
