/** The assistant conversation, shared by the status-update panel and the chat-only panel. */
import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, ReactElement, ReactNode } from 'react';
import type {
  AdvisorBrief,
  ChatMessage,
  ChatSession,
  CitedEvidence,
  PredictionRef,
  SuggestedFields,
  UpdateSuggestion,
} from '../../contracts/api';
import { apiClient } from '../../api';
import { ChatService } from '../../features/chat/chat-service';
import { CALL_OPENING, DRAFT_MESSAGE, FILL_FROM_NOTE, draftText } from '../../features/chat/draft';
import { describeAiError, describeBriefReview, describeChatReply, resolveSendFailure } from '../../features/ai/ai-failure';
import type { ReviewNotice } from '../../features/ai/ai-failure';
import { signalLabel } from '../../features/advisor/feature-labels';
import { todayVietnam } from '../../features/advisor/work';
import { FIELD_LABEL, suggestedValues, valueText } from '../../features/advisor/suggestion';
import type { FieldKey } from '../../features/advisor/suggestion';
import { Button } from '../ui/Button';
import { AiReviewNotice } from '../ai/AiReviewNotice';
import ui from '../ui/ui.module.css';
import dialogStyles from '../ui/Dialog.module.css';
import styles from './AdvisorChatDrawer.module.css';

const chatService = new ChatService(apiClient);

type Entry =
  | { type: 'message'; message: ChatMessage }
  | { type: 'note'; id: number; text: string }
  | { type: 'suggestion'; id: number; suggestion: UpdateSuggestion };

interface Failure {
  message: string;
  retry?: () => void;
}

export interface AssistantChatProps {
  predictionRef: PredictionRef;
  /** Set when a status form sits beside the chat: enables filling it from a note. */
  onFill?: (fields: SuggestedFields) => void;
  onBriefFinalized?: (brief: AdvisorBrief) => void;
  /** Set when the chat is the whole panel, to offer a way out after it ends. */
  onClose?: () => void;
  /** A new non-zero value moves the cursor to the input. */
  focusRequest?: number;
  /** Hides the conversation, leaving the quick actions and input. */
  compact?: boolean;
  /** The advisor sent something, so there is a conversation to show. */
  onActivity?: () => void;
}

let localId = 0;

/** Server detail is for logs, not for the advisor. */
const plain = (message: string): string => message.split(' Chi tiết: ')[0];

function formatTime(iso: string | null): string {
  return iso ? new Date(iso).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) : '';
}

const bold = (text: string): ReactNode[] => text.split(/\*\*(.+?)\*\*/).map((part, i) => (i % 2 ? <strong key={i}>{part}</strong> : part));

/** Paragraphs, bullet points, quotes and **bold**. */
function FormattedContent({ text }: { text: string }): ReactElement {
  const elements: ReactElement[] = [];
  let list: string[] = [];
  const flush = () => {
    if (list.length)
      elements.push(
        <ul key={`l-${elements.length}`}>
          {list.map((item, i) => (
            <li key={i}>{bold(item)}</li>
          ))}
        </ul>,
      );
    list = [];
  };
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (line.startsWith('- ') || line.startsWith('* ')) {
      list.push(line.slice(2));
      continue;
    }
    flush();
    if (line.startsWith('> '))
      elements.push(<blockquote key={elements.length}>{bold(line.slice(2).replace(/^\*(?!\*)|(?<!\*)\*$/g, ''))}</blockquote>);
    else if (line) elements.push(<p key={elements.length}>{bold(line)}</p>);
  }
  flush();
  return <>{elements}</>;
}

export function TypingIndicator(): ReactElement {
  return (
    <div className={`${styles.reply} ${styles.typing}`} role="status" aria-label="Trợ lý đang trả lời">
      <span />
      <span />
      <span />
    </div>
  );
}

export function SuggestionCard({
  suggestion,
  applied,
  disabled,
  onFill,
}: {
  suggestion: UpdateSuggestion;
  applied: boolean;
  disabled?: boolean;
  onFill: () => void;
}): ReactElement {
  const values = Object.entries(suggestedValues(suggestion.fields, todayVietnam())) as [FieldKey, string][];
  if (!values.length)
    return (
      <div className={styles.card}>
        <p>Chưa nhận ra mục nào. Hãy ghi rõ hơn: đã gọi hay nhắn, kết quả, ngày hẹn.</p>
      </div>
    );
  return (
    <div className={styles.card} data-card>
      {/* The button sits at the top so a short conversation area still shows it. */}
      <div className={styles.cardHead}>
        <strong>Gợi ý điền phiếu</strong>
        <button type="button" className={`${ui.buttonPrimary} ${ui.small}`} disabled={disabled} onClick={onFill}>
          Điền vào phiếu
        </button>
      </div>
      <dl>
        {values.map(([key, value]) => (
          <div key={key}>
            <dt>{FIELD_LABEL[key]}</dt>
            <dd>{valueText(key, value)}</dd>
          </div>
        ))}
      </dl>
      <p className={ui.meta}>
        {suggestion.source === 'rules' ? 'Gợi ý theo từ khóa, hãy kiểm tra lại.' : 'AI có thể sai, hãy kiểm tra lại.'}
      </p>
      {applied && (
        <span className={ui.meta} role="status">
          Đã đưa vào phiếu. Bấm Lưu để lưu.
        </span>
      )}
    </div>
  );
}

function CopyButton({ text }: { text: string }): ReactElement {
  const [state, setState] = useState<'idle' | 'done' | 'failed'>('idle');
  const copy = () => {
    Promise.resolve()
      .then(() => navigator.clipboard.writeText(text))
      .then(
        () => setState('done'),
        () => setState('failed'),
      );
  };
  return (
    <button type="button" className={`${ui.small} ${styles.copy}`} onClick={copy}>
      {state === 'done' ? 'Đã sao chép' : state === 'failed' ? 'Không sao chép được' : 'Sao chép'}
    </button>
  );
}

export function MessageBubble({ message, draft = false }: { message: ChatMessage; draft?: boolean }): ReactElement {
  const mine = message.role === 'advisor';
  const review = mine ? null : describeChatReply(message.content);
  const quoted = /^\s*>/m.test(message.content);
  return (
    <div className={mine ? styles.mine : styles.reply}>
      <span className={ui.meta}>
        {mine ? 'Bạn' : 'Trợ lý'}
        {message.createdAt ? ` · ${formatTime(message.createdAt)}` : ''}
      </span>
      {review !== null && <AiReviewNotice notice={review} />}
      <FormattedContent text={message.content} />
      {!mine && (quoted || (draft && review === null)) && <CopyButton text={draftText(message.content)} />}
      {!mine && message.citedEvidence?.length > 0 && (
        <details className={ui.details}>
          <summary>Dẫn chứng ({message.citedEvidence.length})</summary>
          <ul>
            {message.citedEvidence.map((ev: CitedEvidence, i: number) => {
              const value =
                ev.observedValue !== undefined && ev.observedValue !== null
                  ? String(ev.observedValue)
                  : ev.contribution !== undefined
                    ? `${ev.contribution > 0 ? '+' : ''}${ev.contribution.toFixed(2)}`
                    : '';
              return (
                <li key={i} title={ev.description ?? ev.featureName}>
                  {signalLabel(ev.featureName)}
                  {value ? `: ${value}` : ''}
                </li>
              );
            })}
          </ul>
        </details>
      )}
    </div>
  );
}

export function AssistantChat({
  predictionRef,
  onFill,
  onBriefFinalized,
  onClose,
  focusRequest = 0,
  compact = false,
  onActivity,
}: AssistantChatProps): ReactElement {
  const [session, setSession] = useState<ChatSession | null>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [quickPrompts, setQuickPrompts] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const [sending, setSending] = useState(false);
  const [input, setInput] = useState('');
  const [noteMode, setNoteMode] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [applied, setApplied] = useState<number | null>(null);

  const [confirming, setConfirming] = useState(false);
  const [advisorNotes, setAdvisorNotes] = useState('');
  const [finalizing, setFinalizing] = useState(false);
  const [finalizeError, setFinalizeError] = useState<string | null>(null);
  const [summary, setSummary] = useState<{ review: ReviewNotice | null } | null>(null);

  const log = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const confirmBox = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (confirming) confirmBox.current?.querySelector('textarea')?.focus();
  }, [confirming]);

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    setFailure(null);
    (async () => {
      const active = await chatService.createOrResumeSession({
        codeModule: predictionRef.codeModule,
        codePresentation: predictionRef.codePresentation,
        studentKey: predictionRef.studentKey,
      });
      const [history, prompts] = await Promise.all([
        chatService.listMessages(active.sessionId),
        onFill ? Promise.resolve([]) : chatService.getQuickPrompts().catch(() => active.quickPrompts),
      ]);
      if (!mounted) return;
      setSession(active);
      setEntries(history.map((message) => ({ type: 'message', message })));
      setQuickPrompts(prompts.length || onFill ? prompts : active.quickPrompts);
    })()
      .catch((cause: unknown) => {
        if (mounted) setFailure({ message: plain(describeAiError(cause, 'Không mở được trợ lý.')), retry: () => setAttempt((n) => n + 1) });
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional: re-run only when the prediction ref or attempt changes
  }, [predictionRef.codeModule, predictionRef.codePresentation, predictionRef.studentKey, attempt]);

  // Scrolls the log only, never the form or the page around it.
  useEffect(() => {
    const view = log.current;
    if (!view) return;
    view.scrollTop = view.scrollHeight;
    // A new suggestion is read from its top, not from its last line.
    const card =
      !sending && !failure && entries[entries.length - 1]?.type === 'suggestion'
        ? Array.from(view.querySelectorAll('[data-card]')).pop()
        : null;
    if (card) view.scrollTop += card.getBoundingClientRect().top - view.getBoundingClientRect().top - 8;
  }, [entries, sending, failure, compact]);

  useEffect(() => {
    const box = field.current;
    if (!box) return;
    box.style.height = 'auto';
    if (input) box.style.height = `${Math.min(box.scrollHeight + 2, 140)}px`;
  }, [input]);

  const ready = !loading && session !== null && session.status === 'active';
  useEffect(() => {
    if (focusRequest && ready) field.current?.focus();
  }, [focusRequest, ready]);

  async function send(content: string) {
    if (!content || !session || sending) return;
    onActivity?.();
    setSending(true);
    setFailure(null);
    // Shown before the server answers.
    const mine: Entry = {
      type: 'message',
      message: {
        messageId: --localId,
        sessionId: session.sessionId,
        role: 'advisor',
        content,
        citedEvidence: [],
        tokensUsed: 0,
        createdAt: new Date().toISOString(),
      },
    };
    setEntries((list) => [...list, mine]);
    try {
      const reply = await chatService.sendMessage(session.sessionId, content);
      setEntries((list) => [...list, { type: 'message', message: reply }]);
    } catch (cause) {
      const result = resolveSendFailure(cause);
      if (result.discardMessage) {
        setEntries((list) => list.filter((entry) => entry !== mine));
        setInput(content);
        setFailure({ message: result.message });
      } else {
        setFailure({
          message: plain(result.message),
          retry: () => {
            setEntries((list) => list.filter((entry) => entry !== mine));
            void send(content);
          },
        });
      }
    } finally {
      setSending(false);
    }
  }

  async function suggest(note: string, shown = false) {
    if (!note || !session || sending) return;
    onActivity?.();
    setSending(true);
    setFailure(null);
    if (!shown) setEntries((list) => [...list, { type: 'note', id: --localId, text: note }]);
    try {
      const suggestion = await chatService.suggestUpdate(session.sessionId, note.slice(0, 2000));
      setEntries((list) => [...list, { type: 'suggestion', id: --localId, suggestion }]);
      setNoteMode(false);
    } catch (cause) {
      setFailure({ message: plain(describeAiError(cause, 'Chưa gợi ý được phiếu.')), retry: () => void suggest(note, true) });
    } finally {
      setSending(false);
    }
  }

  function submit() {
    const content = input.trim();
    if (!content || !ready || sending) return;
    setInput('');
    void (noteMode ? suggest(content) : send(content));
  }

  /** With a note already typed, the button uses it; otherwise it asks for one. */
  function fillFromNote() {
    if (noteMode) {
      setNoteMode(false);
      return;
    }
    const content = input.trim();
    if (content) {
      setInput('');
      void suggest(content);
      return;
    }
    setNoteMode(true);
    field.current?.focus();
  }

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    submit();
  };

  async function finalize() {
    if (!session || finalizing) return;
    setFinalizing(true);
    setFinalizeError(null);
    try {
      const brief = await chatService.finalizeBrief(session.sessionId, { advisorNotes: advisorNotes.trim() || undefined });
      setSession((current) => (current ? { ...current, status: 'finalized', briefId: brief.briefId } : null));
      setConfirming(false);
      setSummary({ review: describeBriefReview(brief) });
      onBriefFinalized?.(brief);
    } catch (cause) {
      setFinalizeError(plain(describeAiError(cause, 'Chưa tạo được bản tóm tắt.')));
    } finally {
      setFinalizing(false);
    }
  }

  const finalized = session?.status === 'finalized';
  const disabled = !ready || sending;
  const messageCount = entries.filter((entry) => entry.type === 'message').length;
  // With the conversation hidden, a failure (usually opening the assistant) shows above the input.
  const problem = failure && (
    <div role="alert" className={`${ui.notice} ${ui.danger}`}>
      <span>{failure.message}</span>
      {failure.retry && (
        <button type="button" className={ui.small} disabled={sending} onClick={failure.retry}>
          Thử lại
        </button>
      )}
    </div>
  );

  return (
    <>
      <div className={styles.log} ref={log} role="log" aria-label="Nội dung hội thoại" hidden={compact}>
        {loading && (
          <p className={ui.loading} role="status">
            Đang mở trợ lý…
          </p>
        )}
        {ready && onFill && !entries.length && (
          <p className={ui.meta}>Kể ngắn cuộc gọi rồi bấm “{FILL_FROM_NOTE}”. Bạn kiểm tra và bấm Lưu.</p>
        )}
        {entries.map((entry, i) => {
          if (entry.type === 'note')
            return (
              <div key={entry.id} className={styles.mine}>
                <span className={ui.meta}>Bạn · ghi chú</span>
                <p>{entry.text}</p>
              </div>
            );
          if (entry.type === 'suggestion')
            return (
              <SuggestionCard
                key={entry.id}
                suggestion={entry.suggestion}
                applied={applied === entry.id}
                onFill={() => {
                  setApplied(entry.id);
                  onFill?.(entry.suggestion.fields);
                }}
              />
            );
          const before = entries[i - 1];
          const draft = before?.type === 'message' && before.message.content === DRAFT_MESSAGE.prompt;
          return <MessageBubble key={entry.message.messageId} message={entry.message} draft={draft} />;
        })}
        {sending && <TypingIndicator />}
        {!compact && problem}
        {summary?.review && <AiReviewNotice notice={summary.review} role="alert" />}
        {summary && (
          <p role="status" className={`${ui.notice} ${ui.ok}`}>
            Đã lưu bản tóm tắt vào hồ sơ sinh viên.
          </p>
        )}
        {finalized && (
          <div className={ui.notice}>
            <span>Cuộc trò chuyện này đã kết thúc.</span>
            {onClose && (
              <Button variant="secondary" onClick={onClose}>
                Về hồ sơ
              </Button>
            )}
          </div>
        )}
        {ready && messageCount > 1 && (
          <button
            type="button"
            className={`${ui.quiet} ${ui.small} ${styles.finish}`}
            disabled={sending}
            onClick={() => {
              setFinalizeError(null);
              setConfirming(true);
            }}
          >
            Kết thúc và tóm tắt
          </button>
        )}
      </div>

      <div className={styles.composer}>
        {compact && problem}
        {onFill ? (
          <div className={styles.actions} role="group" aria-label="Việc nhanh">
            {[CALL_OPENING, DRAFT_MESSAGE].map((action) => (
              <button
                key={action.label}
                type="button"
                className={ui.small}
                disabled={disabled}
                onClick={() => {
                  setNoteMode(false);
                  void send(action.prompt);
                }}
              >
                {action.label}
              </button>
            ))}
            <button type="button" className={ui.small} aria-pressed={noteMode} disabled={disabled} onClick={fillFromNote}>
              {FILL_FROM_NOTE}
            </button>
          </div>
        ) : (
          quickPrompts.length > 0 &&
          ready && (
            <div className={styles.actions} role="group" aria-label="Câu hỏi gợi ý">
              {quickPrompts.map((prompt) => (
                <button key={prompt} type="button" className={ui.small} disabled={sending} onClick={() => void send(prompt)}>
                  {prompt}
                </button>
              ))}
            </div>
          )
        )}
        <div className={styles.inputRow}>
          <textarea
            ref={field}
            className={ui.input}
            aria-label="Tin nhắn gửi Trợ lý AI"
            maxLength={noteMode ? 2000 : 4000}
            placeholder={
              finalized
                ? 'Đã kết thúc'
                : noteMode
                  ? 'Kể lại: đã gọi, bạn ấy bận đi làm, hẹn tuần sau…'
                  : onFill
                    ? 'Hỏi trợ lý hoặc ghi lại cuộc gọi…'
                    : 'Nhập câu hỏi…'
            }
            value={input}
            disabled={!ready}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={onKeyDown}
            rows={1}
          />
          <Button variant="primary" onClick={submit} disabled={disabled || !input.trim()}>
            {noteMode ? 'Gợi ý' : 'Gửi'}
          </Button>
        </div>
      </div>

      {confirming && (
        <div
          className={styles.confirmOverlay}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.stopPropagation();
              if (!finalizing) setConfirming(false);
            }
          }}
        >
          <div className={dialogStyles.dialog} ref={confirmBox} tabIndex={-1} role="dialog" aria-labelledby="finalize-title">
            <h2 id="finalize-title">Kết thúc và tóm tắt trò chuyện</h2>
            <p>
              Bản tóm tắt được lưu vào hồ sơ để bạn xem lại. Không gửi gì cho sinh viên.{onFill ? ' Phiếu cập nhật chưa được lưu.' : ''}
            </p>
            <label className={ui.field}>
              Ghi chú của bạn (tùy chọn)
              <textarea
                className={ui.input}
                maxLength={4000}
                value={advisorNotes}
                onChange={(event) => setAdvisorNotes(event.target.value)}
                disabled={finalizing}
              />
            </label>
            {finalizeError !== null && (
              <p role="alert" className={ui.fieldError}>
                {finalizeError}
              </p>
            )}
            <div className={dialogStyles.actions}>
              <Button variant="ghost" onClick={() => setConfirming(false)} disabled={finalizing}>
                Hủy
              </Button>
              <Button variant="primary" onClick={() => void finalize()} disabled={finalizing}>
                {finalizing ? 'Đang tóm tắt…' : 'Tạo bản tóm tắt'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
