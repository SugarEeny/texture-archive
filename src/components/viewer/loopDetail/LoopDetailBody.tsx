/** 区間の詳細調整モーダルの中身（PC の中央ダイアログと SP の下シートで共用） */
import type { ReactNode } from 'react';
import { useIsMobileLayout } from '@/hooks/useIsMobileLayout';
import { useLoopDetailDraft } from '@/hooks/viewer/useLoopDetailDraft';
import type { LoopDraft } from '@/utils/loopDraft';
import type { SheetGrabHandlers } from '../list/ViewerBookmarkSheet';
import { LoopSeamPreview } from './LoopSeamPreview';
import { LoopDetailFooter } from './LoopDetailFooter';
import { LoopDetailWaveformArea } from './LoopDetailWaveformArea';
import { LoopTimeStepperRow } from './LoopTimeStepperRow';

export interface LoopDetailBodyProps {
  kind: 'audio' | 'video';
  contentId: number;
  fileIndex: number;
  audioIndex?: number;
  duration: number;
  fps?: number;
  /** 開いた時点の区間（秒） */
  initial: { a: number; b: number };
  title: string;
  subtitle?: string;
  /** 動画のコマ対を差し込む口。下書きと nudge は本体が持つので render 関数で受ける */
  renderTop?: (ctx: {
    draft: LoopDraft;
    nudge: (edge: 'a' | 'b', dir: -1 | 1) => void;
  }) => ReactNode;
  /** 反映する区間（ミリ秒）。呼んだ後に閉じる */
  onApply: (startMs: number, endMs: number) => void;
  /** 継ぎ目の試聴を始める直前に呼ぶ（主の再生を止める） */
  onBeforeSeamPreview?: () => void;
}

interface Props extends LoopDetailBodyProps {
  /** 閉じる（SP は下へ滑らせてから閉じる） */
  onRequestClose: () => void;
  grabHandlers?: SheetGrabHandlers;
}

export function LoopDetailBody({
  kind,
  contentId,
  fileIndex,
  audioIndex,
  duration,
  fps,
  initial,
  title,
  subtitle,
  renderTop,
  onApply,
  onBeforeSeamPreview,
  onRequestClose,
  grabHandlers
}: Props) {
  const d = useLoopDetailDraft({ initial, duration, fps });
  const isMobile = useIsMobileLayout();
  const lengthLabel = `区間 ${(d.draft.b - d.draft.a).toFixed(3)} 秒`;
  const apply = () => {
    onApply(Math.round(d.draft.a * 1000), Math.round(d.draft.b * 1000));
    onRequestClose();
  };
  return (
    <div className='flex flex-col gap-4'>
      {grabHandlers && (
        <div className='flex shrink-0 touch-none select-none justify-center' {...grabHandlers}>
          <div className='h-1 w-9 rounded-full bg-black/15 dark:bg-white/20' />
        </div>
      )}
      <div className='min-w-0'>
        <div className='flex items-baseline justify-between gap-3'>
          <h2 aria-hidden className='text-base font-bold'>
            区間リピートの詳細調整
          </h2>
          {/* SP はフッターが狭いので区間の長さを見出しの右に出す（承認済みデザインの SP 版） */}
          {isMobile && (
            <span className='shrink-0 text-xs text-muted-foreground tabular-nums'>
              {lengthLabel}
            </span>
          )}
        </div>
        <p className='truncate text-xs text-muted-foreground'>
          {title}
          {subtitle ? ` ・ ${subtitle}` : ''}
        </p>
      </div>
      {kind === 'video' && renderTop?.({ draft: d.draft, nudge: d.nudge })}
      {kind === 'audio' && (
        <LoopTimeStepperRow
          draft={d.draft}
          step={d.step}
          onStepChange={d.setStep}
          onNudge={d.nudge}
        />
      )}
      <LoopDetailWaveformArea
        contentId={contentId}
        fileIndex={fileIndex}
        audioIndex={audioIndex}
        duration={duration}
        fps={fps}
        draft={d.draft}
        onDraftChange={d.setDraft}
      />
      <LoopDetailFooter
        lengthLabel={isMobile ? null : lengthLabel}
        onCancel={onRequestClose}
        onApply={apply}
        leftSlot={
          <LoopSeamPreview
            contentId={contentId}
            fileIndex={fileIndex}
            audioIndex={audioIndex}
            draft={d.draft}
            onBeforePlay={onBeforeSeamPreview}
          />
        }
      />
    </div>
  );
}
