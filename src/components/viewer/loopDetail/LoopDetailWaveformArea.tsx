/** 詳細調整モーダルの波形欄。peaks の状態に応じて、波形（ミニマップ + 拡大 + ツールバー）か案内を出す */
import { useWaveformPeaks } from '@/hooks/viewer/useWaveformPeaks';
import { useWaveformViewport, ZOOM_STEP } from '@/hooks/viewer/useWaveformViewport';
import type { LoopDraft } from '@/utils/loopDraft';
import { fitRange } from '@/utils/waveformView';
import { WaveformDetail } from './WaveformDetail';
import { WaveformMinimap } from './WaveformMinimap';
import { WaveformToolbar } from './WaveformToolbar';

interface Props {
  contentId: number;
  fileIndex: number;
  audioIndex?: number;
  duration: number;
  fps?: number;
  draft: LoopDraft;
  onDraftChange: (d: LoopDraft) => void;
}

const MESSAGES = {
  loading: '波形を読み込み中…',
  pending: '波形を作成中…',
  unsupported: '音声がありません',
  failed: '波形を読み込めませんでした'
} as const;

export function LoopDetailWaveformArea({
  contentId,
  fileIndex,
  audioIndex,
  duration,
  fps,
  draft,
  onDraftChange
}: Props) {
  const peaks = useWaveformPeaks(contentId, fileIndex, audioIndex);
  // 初期表示は区間に合わせる（開いた時点の区間。以後は viewport が持つ）
  const vp = useWaveformViewport(duration, fitRange(draft.a, draft.b, duration));

  const toolbar = (disabled: boolean) => (
    <WaveformToolbar
      view={vp.view}
      duration={duration}
      hasRange
      disabled={disabled}
      onSlider={vp.setSlider}
      onZoomOut={() => vp.zoomCenter(1 / ZOOM_STEP)}
      onZoomIn={() => vp.zoomCenter(ZOOM_STEP)}
      onShowAll={vp.showAll}
      onShowRange={() => vp.showRange(draft.a, draft.b)}
    />
  );

  if (peaks.status !== 'ready') {
    // 読み込み後と同じ骨組み（ミニマップ h-6 / 目盛り h-11 = チップ h-6 + 目盛り h-5 / 拡大波形 120px / 操作行）で
    // 場所を取り、読み込みで欄の高さが変わらないようにする。操作行は同じ部品なので SP の折り返しも一致する
    return (
      <div className='flex flex-col gap-3'>
        <div aria-hidden className='h-6 rounded-lg bg-muted' />
        <div>
          <div aria-hidden className='h-11' />
          <div
            role='status'
            className='flex h-[120px] items-center justify-center rounded-lg bg-muted text-sm text-muted-foreground'
          >
            {MESSAGES[peaks.status]}
          </div>
        </div>
        {toolbar(true)}
      </div>
    );
  }
  return (
    <div className='flex flex-col gap-3'>
      <WaveformMinimap
        levels={peaks.levels}
        duration={duration}
        view={vp.view}
        range={draft}
        onViewChange={vp.setView}
      />
      <WaveformDetail
        contentId={contentId}
        fileIndex={fileIndex}
        audioIndex={audioIndex}
        levels={peaks.levels}
        view={vp.view}
        range={draft}
        duration={duration}
        fps={fps}
        onRangeChange={onDraftChange}
        onCenterOn={vp.centerOn}
        update={vp.update}
      />
      {toolbar(false)}
    </div>
  );
}
