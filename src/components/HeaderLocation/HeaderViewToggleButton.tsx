import { MapPin, Music2, Search, type LucideIcon } from 'lucide-react';
import { Button } from '../ui/button';
import type { ContentsHeaderViewKey } from '../../hooks/useContentsHeaderView';

interface Props {
  /** 押すと出す表示。null なら切り替える先が無いので何も出さない */
  next: ContentsHeaderViewKey | null;
  onToggle: () => void;
  /** 検索語が効いているのに検索欄を隠しているとき true（隠しても効いていることを残す） */
  dotted?: boolean;
}

const VIEW: Record<ContentsHeaderViewKey, { icon: LucideIcon; label: string }> = {
  search: { icon: Search, label: '検索を表示' },
  location: { icon: MapPin, label: '現在地を表示' },
  mini: { icon: Music2, label: 'ミニプレイヤーを表示' }
};

/**
 * SP ヘッダー中央の右端に置く表示の切り替えボタン（1 つ）。押すたびに次の表示へ回す。
 * アイコンと名前は「押すと出るもの」
 */
export function HeaderViewToggleButton({ next, onToggle, dotted = false }: Props) {
  if (!next) return null;
  const { icon: Icon, label } = VIEW[next];
  return (
    <Button
      variant='ghost'
      size='icon'
      className='relative shrink-0 rounded-lg text-muted-foreground'
      aria-label={dotted ? `${label}（検索語あり）` : label}
      onClick={onToggle}
    >
      <Icon className='size-4' />
      {dotted && (
        <span
          data-testid='entry-dot'
          className='absolute right-[3px] top-[3px] size-2.5 rounded-full bg-primary'
        />
      )}
    </Button>
  );
}
