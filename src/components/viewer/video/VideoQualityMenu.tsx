import { SlidersHorizontal } from 'lucide-react';
import { cn } from '@/lib/utils';
import { FLOATING_ICON, FLOATING_HOVER } from '../floatingMenuStyles';
import { ViewerSelectMenu } from '../ViewerSelectMenu';
import type { VideoQuality } from '../../../types/video';

const LABEL: Record<VideoQuality, string> = {
  original: '原画質',
  '1080p': '1080p',
  '720p': '720p',
  '480p': '480p',
  '360p': '360p'
};

const ITEM = `w-full text-left text-xs rounded-lg px-2 py-1.5 ${FLOATING_HOVER}`;

interface Props {
  quality: VideoQuality;
  qualities: VideoQuality[];
  onChange: (q: VideoQuality) => void;
  /** SP（タッチ端末・幅<1024）のとき true — 画質ラベルを非表示にしアイコンのみにする */
  sp?: boolean;
}

/** 画質選択メニュー。回転サーフェス内でも正しい向きで開く ViewerSelectMenu を使用。 */
export function VideoQualityMenu({ quality, qualities, onChange, sp = false }: Props) {
  if (qualities.length === 0) return null;
  return (
    <ViewerSelectMenu
      trigger={
        <button
          type='button'
          title='画質'
          className={`flex items-center gap-1 rounded-lg px-2 py-1 text-xs ${FLOATING_ICON} ${FLOATING_HOVER}`}
        >
          <SlidersHorizontal className='size-4' />
          {!sp && (
            <span className='inline-block min-w-[2.5rem] text-center tabular-nums'>
              {LABEL[quality]}
            </span>
          )}
        </button>
      }
    >
      {qualities.map((q) => (
        <button
          key={q}
          type='button'
          className={cn(ITEM, q === quality ? 'text-primary' : FLOATING_ICON)}
          onClick={() => onChange(q)}
        >
          {LABEL[q]}
        </button>
      ))}
    </ViewerSelectMenu>
  );
}
