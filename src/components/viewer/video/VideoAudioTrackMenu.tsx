import { AudioLines } from 'lucide-react';
import { cn } from '@/lib/utils';
import { FLOATING_ICON, FLOATING_HOVER, FLOATING_TEXT_MUTED } from '../floatingMenuStyles';
import { ViewerSelectMenu } from '../ViewerSelectMenu';
import { videoAudioTrackLabels, videoAudioChannelLabel } from '../../../utils/videoAudioTrackLabel';
import type { VideoAudioTrack } from '../../../types/video';

const ITEM = `w-full text-left text-xs rounded-lg px-2 py-1.5 ${FLOATING_HOVER} flex items-center justify-between gap-4 whitespace-nowrap`;

interface Props {
  tracks: VideoAudioTrack[];
  /** サーバが実際に採用したトラックの相対 index（descriptor.audioTrack）。音声なしは null */
  current: number | null;
  onChange: (index: number) => void;
  /** SP（タッチ端末・幅<1024）のとき true — ラベルを非表示にしアイコンのみにする */
  sp?: boolean;
}

/**
 * 音声トラック選択メニュー。2 本未満（単音声。大半の動画）では操作バーを現状と
 * 1px も変えないため何も描画しない。ラベルは一覧用の videoAudioTrackLabels で作る
 * （同じ言語のトラックが並ぶ「声あり/声なし」等の作品を番号で見分けるため）。
 */
export function VideoAudioTrackMenu({ tracks, current, onChange, sp = false }: Props) {
  if (tracks.length < 2) return null;
  const labels = videoAudioTrackLabels(tracks);
  const channelLabels = tracks.map((t) => videoAudioChannelLabel(t.channels));
  const currentIndex = tracks.findIndex((t) => t.index === current);
  const currentLabel = currentIndex >= 0 ? labels[currentIndex] : '音声';

  return (
    <ViewerSelectMenu
      trigger={
        <button
          type='button'
          title='音声'
          className={`flex items-center gap-1 rounded-lg px-2 py-1 text-xs ${FLOATING_ICON} ${FLOATING_HOVER}`}
        >
          <AudioLines className='size-4' />
          {!sp && (
            <span className='inline-block min-w-[2.75rem] max-w-[8rem] truncate text-center'>
              {currentLabel}
            </span>
          )}
        </button>
      }
    >
      {tracks.map((track, i) => (
        <button
          key={track.index}
          type='button'
          className={cn(ITEM, track.index === current ? 'text-primary' : FLOATING_ICON)}
          onClick={() => onChange(track.index)}
        >
          <span>{labels[i]}</span>
          {channelLabels[i] && <span className={FLOATING_TEXT_MUTED}>{channelLabels[i]}</span>}
        </button>
      ))}
    </ViewerSelectMenu>
  );
}
