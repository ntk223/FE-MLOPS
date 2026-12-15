/** SCR-03: the status update panel docked beside the student profile, with the assistant under the form. */
import { useEffect, useId, useReducer, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent, PointerEvent, ReactElement, ReactNode } from 'react';
import type { SuggestedFields } from '../contracts/api';
import { DockPanel } from './ui/DockPanel';
import { Icon } from './ui/Icon';
import dialog from './ui/Dialog.module.css';
import styles from './ui/ui.module.css';
import panel from './chat/AdvisorChatDrawer.module.css';
import { InfoTip } from './ui/InfoTip';
import { AssistantChat } from './chat/AssistantChat';
import { PRIVACY_TIP } from './chat/AdvisorChatDrawer';
import { workApi } from '../features/advisor/work-api';
import type { Contact, ContactInput, Ref } from '../features/advisor/work-api';
import { contactBody, dateAfter, isForbidden, todayVietnam, validateContact, validateOutcome } from '../features/advisor/work';
import { errorCode, shortDate } from '../features/advisor/feedback';
import { channels, observations, outcomes, statuses } from '../features/advisor/labels';
import { FIELD_LABEL, formReducer, initialFormState, valueText } from '../features/advisor/suggestion';
import type { ContactValues, FieldKey } from '../features/advisor/suggestion';

export type { ContactValues } from '../features/advisor/suggestion';

/** Either the message that blocks saving, or the request body. */
export function contactSubmission(
  values: ContactValues,
  contact: Contact | null,
  today: string,
): { error: string } | { body: ContactInput } {
  const { status, outcomeCode, date } = values;
  if (!values.channel) return { error: 'Vui lòng chọn kênh liên hệ.' };
  if (!status) return { error: 'Vui lòng chọn trạng thái.' };
  const closed = status === 'closed';
  const error =
    validateOutcome(status, outcomeCode, values.outcome) ||
    validateContact(status, closed && outcomeCode !== 'other' ? outcomeCode : values.outcome, date, today, contact?.follow_up_date ?? null);
  if (error) return { error };
  const fields = { channel: values.channel, status, note: values.note, outcome: closed && outcomeCode === 'other' ? values.outcome : '' };
  return {
    body: {
      ...contactBody(fields, date, contact),
      outcome_code: closed ? outcomeCode : null,
      needs_support: values.needsSupport || null,
      main_barrier: values.barrier || null,
      support_given: values.support || null,
    },
  };
}

export function saveError(cause: unknown): string {
  if (errorCode(cause) === 'INTERVENTION_OWNER_REQUIRED') return 'Chỉ người ghi ca (hoặc cố vấn được chuyển ca) mới sửa được.';
  if (isForbidden(cause)) return 'Bạn không có quyền lưu thông tin này.';
  return 'Không thể lưu. Nội dung vẫn được giữ để bạn thử lại.';
}

const AiMark = (): ReactElement => <span className={`${styles.badge} ${styles.info}`}>AI gợi ý</span>;

function Choices({
  legend,
  name,
  options,
  value,
  onChange,
  ai = false,
}: {
  legend: string;
  name: string;
  options: Record<string, string>;
  value: string;
  onChange: (value: string) => void;
  ai?: boolean;
}): ReactElement {
  return (
    <fieldset>
      <legend>
        {legend}
        {ai && (
          <>
            {' '}
            <AiMark />
          </>
        )}
      </legend>
      <div className={styles.chips}>
        {Object.entries(options).map(([code, label]) => (
          <label key={code} className={styles.chip}>
            <input type="radio" name={name} value={code} checked={value === code} onChange={() => onChange(code)} />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** A suggestion to put into the form; a new `seq` applies it again. */
export interface Fill {
  seq: number;
  fields: SuggestedFields;
}

interface FormProps {
  student: Ref;
  contact: Contact | null;
  fill?: Fill | null;
  onSaved: () => void;
  onCancel: () => void;
  onBusy?: (busy: boolean) => void;
}

export function ContactForm({ student, contact, fill = null, onSaved, onCancel, onBusy }: FormProps): ReactElement {
  const fillAction = (next: Fill) => ({ type: 'fill' as const, fields: next.fields, today: todayVietnam(), retryDate: dateAfter(2) });
  const [state, dispatch] = useReducer(formReducer, contact, (initial) => {
    const base = initialFormState(initial);
    return fill ? formReducer(base, fillAction(fill)) : base;
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const applied = useRef(fill?.seq);
  const notice = useRef<HTMLDivElement>(null);
  const [arrived, setArrived] = useState(0);
  const { values, ai, pending, filled } = state;
  const { channel, status, note, outcome, outcomeCode, date, needsSupport, barrier, support } = values;
  const savedDate = contact?.follow_up_date ?? null;

  useEffect(() => {
    if (!fill || fill.seq === applied.current) return;
    applied.current = fill.seq;
    dispatch(fillAction(fill));
    setArrived(fill.seq);
  }, [fill]);

  // Brings the result of a suggestion into view once it is on screen.
  useEffect(() => {
    if (arrived) notice.current?.scrollIntoView({ block: 'start' });
  }, [arrived]);

  const edit = (key: keyof ContactValues) => (value: string) => dispatch({ type: 'edit', key, value, retryDate: dateAfter(2) });
  const marked = (key: FieldKey) => ai.includes(key);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const result = contactSubmission(values, contact, todayVietnam());
    if ('error' in result) {
      setError(result.error);
      return;
    }
    setBusy(true);
    onBusy?.(true);
    setError('');
    try {
      await workApi.save(student, result.body, contact?.intervention_id);
      onSaved();
    } catch (cause) {
      setError(saveError(cause));
    } finally {
      setBusy(false);
      onBusy?.(false);
    }
  }

  const observationFields = [
    ['needs_support', 'needsSupport', needsSupport],
    ['main_barrier', 'barrier', barrier],
    ['support_given', 'support', support],
  ] as const;

  const waiting = Object.entries(pending ?? {}) as [FieldKey, string][];

  return (
    <form onSubmit={submit} className={dialog.form}>
      {error && (
        <p role="alert" className={`${styles.notice} ${styles.danger}`}>
          {error}
        </p>
      )}
      {(filled !== null || waiting.length > 0) && (
        <div ref={notice} className={styles.stackTight}>
          {filled !== null && (
            <p role="status" className={`${styles.notice} ${styles.info}`}>
              {filled
                ? `Đã điền ${filled} mục theo gợi ý. Kiểm tra rồi bấm Lưu.`
                : waiting.length
                  ? 'Chưa đổi gì trong phiếu.'
                  : 'Phiếu đã có đủ các mục được gợi ý.'}
            </p>
          )}
          {waiting.length > 0 && (
            <div className={`${styles.notice} ${styles.warn}`} role="group" aria-label="Xác nhận thay nội dung">
              <div className={styles.stackTight}>
                <strong>Thay nội dung bạn đã nhập?</strong>
                <div className={styles.inline}>
                  <button type="button" className={styles.small} onClick={() => dispatch({ type: 'keep' })}>
                    Giữ của tôi
                  </button>
                  <button type="button" className={styles.small} onClick={() => dispatch({ type: 'replace', retryDate: dateAfter(2) })}>
                    Thay bằng gợi ý
                  </button>
                </div>
                {waiting.map(([key, value]) => (
                  <span key={key} className={styles.meta}>
                    {FIELD_LABEL[key]}: “{valueText(key, values[key])}” thành “{valueText(key, value)}”
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
      <Choices legend="Kênh *" name="channel" options={channels} value={channel} onChange={edit('channel')} ai={marked('channel')} />
      <Choices legend="Trạng thái *" name="status" options={statuses} value={status} onChange={edit('status')} ai={marked('status')} />
      {status === 'no_response' && <p className={styles.notice}>Gợi ý: hẹn lại sau 2 ngày và thử kênh khác.</p>}
      <label className={styles.field}>
        <span>
          Hẹn theo dõi
          {marked('date') && (
            <>
              {' '}
              <AiMark />
            </>
          )}
        </span>
        <input
          type="date"
          min={date && date === savedDate ? undefined : todayVietnam()}
          value={date}
          onChange={(e) => edit('date')(e.target.value)}
        />
      </label>
      {status && <p className={styles.notice}>{date ? `Sẽ hoãn đến ${shortDate(date)}/${date.slice(0, 4)}` : 'Sẽ chuyển sang Xong'}</p>}
      <label className={styles.field}>
        <span>
          Ghi chú (không bắt buộc, tối đa 2000)
          {marked('note') && (
            <>
              {' '}
              <AiMark />
            </>
          )}
        </span>
        <textarea maxLength={2000} value={note} onChange={(e) => edit('note')(e.target.value)} />
      </label>
      {status === 'closed' && (
        <>
          <Choices legend="Kết quả *" name="outcome_code" options={outcomes} value={outcomeCode} onChange={edit('outcomeCode')} />
          {outcomeCode === 'other' && (
            <label className={styles.field}>
              Mô tả (bắt buộc khi chọn Khác)
              <textarea required maxLength={2000} value={outcome} onChange={(e) => edit('outcome')(e.target.value)} />
            </label>
          )}
        </>
      )}
      <div className={styles.panelTitle}>
        <h3>Quan sát của cố vấn</h3>
        <InfoTip>Không bắt buộc, chỉ chọn nhóm. Không cần ghi chi tiết. Không dùng cho mô hình.</InfoTip>
      </div>
      {observationFields.map(([name, key, value]) => (
        <div key={name} className={styles.stackTight}>
          <Choices legend={FIELD_LABEL[key]} name={name} options={observations[name]} value={value} onChange={edit(key)} ai={marked(key)} />
          {value && (
            <button type="button" className={`${styles.quiet} ${styles.small}`} onClick={() => edit(key)('')}>
              Bỏ chọn
            </button>
          )}
        </div>
      ))}
      <div className={dialog.actions}>
        <button type="button" disabled={busy} onClick={onCancel}>
          Hủy
        </button>
        <button type="submit" className={styles.buttonPrimary} disabled={busy}>
          {busy ? 'Đang lưu…' : 'Lưu'}
        </button>
      </div>
    </form>
  );
}

export const UPDATE_STATUS = 'Cập nhật tình trạng sinh viên';

/** Share of the panel height, in percent, that the open assistant takes. */
const SPLIT = { start: 45, min: 30, max: 70, step: 5 };
export const clampSplit = (percent: number): number => Math.min(SPLIT.max, Math.max(SPLIT.min, Math.round(percent)));
export const splitAt = (pointerY: number, panelBottom: number, panelHeight: number): number =>
  clampSplit(((panelBottom - pointerY) / panelHeight) * 100);

/** Compact shows only the quick actions and input; open adds the conversation above them. */
function AssistantSection({
  open,
  onOpen,
  children,
}: {
  open: boolean;
  onOpen: (open: boolean) => void;
  children: ReactNode;
}): ReactElement {
  const bodyId = useId();
  const [size, setSize] = useState(SPLIT.start);
  const drag = (event: PointerEvent<HTMLDivElement>) => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const box = event.currentTarget.closest('aside')?.getBoundingClientRect();
    if (box) setSize(splitAt(event.clientY, box.bottom, box.height));
  };
  const nudge = (event: KeyboardEvent) => {
    const step = event.key === 'ArrowUp' ? SPLIT.step : event.key === 'ArrowDown' ? -SPLIT.step : 0;
    if (!step) return;
    event.preventDefault();
    setSize((current) => clampSplit(current + step));
  };
  return (
    <section className={panel.assistant} data-open={open} style={open ? { flexBasis: `${size}%` } : undefined} aria-label="Trợ lý AI">
      {open && (
        <div
          className={panel.splitter}
          role="separator"
          tabIndex={0}
          aria-orientation="horizontal"
          aria-label="Kéo để đổi chiều cao trợ lý"
          title="Kéo để đổi chiều cao"
          aria-valuemin={SPLIT.min}
          aria-valuemax={SPLIT.max}
          aria-valuenow={size}
          onPointerDown={(event) => {
            event.preventDefault();
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={drag}
          onKeyDown={nudge}
        />
      )}
      <div className={panel.assistantBar}>
        <button type="button" className={panel.toggle} aria-expanded={open} aria-controls={bodyId} onClick={() => onOpen(!open)}>
          <span>
            <Icon name="chat" /> Trợ lý AI
          </span>
          <span>{open ? 'Thu gọn' : 'Mở rộng'}</span>
        </button>
        <InfoTip end>{PRIVACY_TIP}</InfoTip>
      </div>
      <div id={bodyId} className={panel.assistantBody}>
        {children}
      </div>
    </section>
  );
}

export function ContactDrawer({
  student,
  name = student.student_key,
  contact,
  assistantOpen = false,
  onAssistantOpen = () => {},
  focusAssistant = 0,
  onSaved,
  onClose,
}: {
  student: Ref;
  name?: string;
  contact: Contact | null;
  assistantOpen?: boolean;
  onAssistantOpen?: (open: boolean) => void;
  focusAssistant?: number;
  onSaved: () => void;
  onClose: () => void;
}): ReactElement {
  const [busy, setBusy] = useState(false);
  const [fill, setFill] = useState<Fill | null>(null);
  const titleId = useId();
  const close = () => {
    if (!busy) onClose();
  };
  const takeSuggestion = (fields: SuggestedFields) => {
    setFill((current) => ({ seq: (current?.seq ?? 0) + 1, fields }));
    // The filled fields have to be checked before saving: give the form the height back.
    onAssistantOpen(false);
  };
  return (
    <DockPanel labelledBy={titleId} onClose={close}>
      <header className={panel.panelHead}>
        <div className={dialog.header}>
          <h2 id={titleId}>{UPDATE_STATUS}</h2>
          <button type="button" className={styles.iconButton} aria-label="Đóng" disabled={busy} onClick={close}>
            <Icon name="close" />
          </button>
        </div>
        <p className={styles.muted}>
          {name} · {student.code_module} · {student.code_presentation}
          {contact && ` · ca ngày ${shortDate(contact.created_at)}`}
        </p>
      </header>
      <div className={dialog.docked}>
        <ContactForm student={student} contact={contact} fill={fill} onSaved={onSaved} onCancel={onClose} onBusy={setBusy} />
      </div>
      <AssistantSection open={assistantOpen} onOpen={onAssistantOpen}>
        <AssistantChat
          focusRequest={focusAssistant}
          compact={!assistantOpen}
          onActivity={() => onAssistantOpen(true)}
          predictionRef={{ codeModule: student.code_module, codePresentation: student.code_presentation, studentKey: student.student_key }}
          onFill={takeSuggestion}
        />
      </AssistantSection>
    </DockPanel>
  );
}
