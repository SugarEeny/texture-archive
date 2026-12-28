/**
 * 詳細調整モーダルのフッター左の「継ぎ目を試聴」。B の 1 秒前から再生 → A へ戻って 1 秒。
 * 音声がない作品（波形が unsupported）では出さない。SP は補足文を畳みアイコンだけのボタンにする。
 */
import { Play, Square } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useSeamPreview } from '@/hooks/viewer/useSeamPreview';
import { useWaveformPeaks } from '@/hooks/viewer/useWaveformPeaks';
import { getLoopSeamUrl } from '@/services/api/waveformApi';
import type { LoopDraft } from '@/utils/loopDraft';

interface Props {
  contentId: number;
  fileIndex: number;
  audioIndex?: number;
  draft: LoopDraft;
  /** 試聴を始める直前（主の再生を止める） */
  onBeforePlay?: () => void;
}

export function LoopSeamPreview({ contentId, fileIndex, audioIndex, draft, onBeforePlay }: Props) {
  const peaks = useWaveformPeaks(contentId, fileIndex, audioIndex);
  const url = getLoopSeamUrl(contentId, {
    fileIndex,
    audioIndex,
    aMs: draft.a * 1000,
    bMs: draft.b * 1000
  });
  const seam = useSeamPreview(url, onBeforePlay);
  if (peaks.status === 'unsupported') return null;
  const label = seam.playing ? '試聴を停止' : '継ぎ目を試聴';
  const Icon = seam.playing ? Square : Play;
  return (
    <div className='flex min-w-0 items-center gap-3'>
      <Button variant='outline' className='rounded-lg' onClick={seam.play} aria-label={label}>
        <Icon className='size-4' aria-hidden />
        <span className='hidden md:inline'>{label}</span>
      </Button>
      <span className='hidden truncate text-xs text-muted-foreground md:inline'>
        B の 1 秒前から再生 → A へ戻って 1 秒
      </span>
    </div>
  );
}
