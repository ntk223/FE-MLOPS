import type { ReactElement } from 'react';
import type { AdvisorBrief, PredictionRef } from '../../contracts/api';
import { Icon } from '../ui/Icon';
import { InfoTip } from '../ui/InfoTip';
import ui from '../ui/ui.module.css';
import { DockPanel } from '../ui/DockPanel';
import { AssistantChat } from './AssistantChat';
import styles from './AdvisorChatDrawer.module.css';

export const PRIVACY_TIP = 'Chỉ dùng mã giả danh và số liệu học tập. Không nhập tên, email hoặc thông tin cá nhân.';

export interface AdvisorChatDrawerProps {
  open: boolean;
  onClose: () => void;
  predictionRef: PredictionRef;
  /** The identifier the page shows, when it is not the module's student key. */
  name?: string;
  onBriefFinalized?: (brief: AdvisorBrief) => void;
}

/** The chat on its own, for views without a status form. */
export function AdvisorChatDrawer({ open, onClose, predictionRef, name, onBriefFinalized }: AdvisorChatDrawerProps): ReactElement | null {
  if (!open) return null;
  return (
    <DockPanel label="Cửa sổ Hỏi đáp với Trợ lý Cố vấn Học thuật" onClose={onClose}>
      <header className={styles.header}>
        <div>
          <div className={ui.inline}>
            <h2>Trợ lý AI</h2>
            <InfoTip>{PRIVACY_TIP}</InfoTip>
          </div>
          <p className={ui.meta}>
            {name ?? predictionRef.studentKey} · {predictionRef.codeModule}-{predictionRef.codePresentation}
          </p>
        </div>
        <button type="button" className={ui.iconButton} onClick={onClose} aria-label="Đóng cửa sổ chat" data-dialog-initial-focus>
          <Icon name="close" />
        </button>
      </header>
      <AssistantChat predictionRef={predictionRef} onBriefFinalized={onBriefFinalized} onClose={onClose} />
    </DockPanel>
  );
}
