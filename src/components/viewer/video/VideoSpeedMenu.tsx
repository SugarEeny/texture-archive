import { Gauge } from 'lucide-react';
import { cn } from '@/lib/utils';
import { FLOATING_ICON, FLOATING_HOVER } from '../floatingMenuStyles';
import { ViewerSelectMenu } from '../ViewerSelectMenu';
import { RATE_OPTIONS } from '../../../hooks/viewer/useVideoDefaultRate';

const ITEM = `w-full text-left text-xs rounded-lg px-2 py-1.5 ${FLOATING_HOVER}`;

interface Props {
  rate: number;
  onChange: (r: number) => void;
  /** SP（タッチ端末・幅<1024）のとき true — 速度ラベルを非表示にしアイコンのみにする */
  sp?: boolean;
}

/** 再生速度メニュー。回転サーフェス内でも正しい向きで開く ViewerSelectMenu を使用。 */
export function VideoSpeedMenu({ rate, onChange, sp = false }: Props) {
  return (
    <ViewerSelectMenu
      trigger={
        <button
          type='button'
          title='再生速度'
          className={`flex items-center gap-1 rounded-lg px-2 py-1 text-xs ${FLOATING_ICON} ${FLOATING_HOVER}`}
        >
          <Gauge className='size-4' />
          {!sp && (
            <span className='inline-block min-w-[2.25rem] text-center tabular-nums'>{rate}x</span>
          )}
        </button>
      }
    >
      {RATE_OPTIONS.map((r) => (
        <button
          key={r}
          type='button'
          className={cn(ITEM, r === rate ? 'text-primary' : FLOATING_ICON)}
          onClick={() => onChange(r)}
        >
          {r}x
        </button>
      ))}
    </ViewerSelectMenu>
  );
}
