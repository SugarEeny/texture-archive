import type { ReactNode } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { Button } from '../ui/button';
import { cn } from '../../lib/utils';

interface Props {
  header: ReactNode;
  progress?: ReactNode;
  actions?: ReactNode;
  /** 展開したときに出す内訳。無ければシェブロンも出さない */
  breakdown?: ReactNode;
  expanded: boolean;
  onToggle: () => void;
  /** 再選択待ちなど「確認が要る」行を warning の 1px 枠で囲む */
  warn?: boolean;
}

/**
 * 進行中の行の骨組み。PC は 1 行（ヘッダー / 進捗 / 操作 / シェブロン）、コンテナが狭いとき
 * （`@max-2xl`。SP）は ヘッダー + シェブロン → 進捗 → 操作（右寄せ）の縦積み。
 * 親（ActiveTaskSection）が `@container`。
 *
 * `content-visibility:auto` の `contain-intrinsic-size` は li の中身の高さ（li 自身は padding 無し
 * なので内側の py-3 を含む）。PC 72px = サムネ 48 + 24。SP の 140px は目安で、折り返し数で前後する。
 */
export function TaskRowLayout({
  header,
  progress,
  actions,
  breakdown,
  expanded,
  onToggle,
  warn = false
}: Props) {
  return (
    <li
      className={cn(
        'border-b border-border last:border-b-0 [content-visibility:auto] [contain-intrinsic-size:auto_72px] @max-2xl:[contain-intrinsic-size:auto_140px]',
        warn && 'p-1'
      )}
    >
      <div className={cn(warn && 'rounded-lg border border-warning')}>
        <div className='flex items-center gap-3 px-4 py-3 @max-2xl:flex-wrap'>
          <div className='min-w-0 flex-1 @max-2xl:basis-[calc(100%-3rem)]'>{header}</div>
          {breakdown && (
            <Button
              variant='ghost'
              size='icon-sm'
              className='order-last shrink-0 @max-2xl:order-2'
              aria-expanded={expanded}
              aria-label={expanded ? '内訳を閉じる' : '内訳を開く'}
              onClick={onToggle}
            >
              {expanded ? <ChevronDown /> : <ChevronRight />}
            </Button>
          )}
          {progress && <div className='shrink-0 @max-2xl:order-3 @max-2xl:w-full'>{progress}</div>}
          {actions && (
            <div className='flex shrink-0 gap-2 @max-2xl:order-4 @max-2xl:w-full @max-2xl:justify-end'>
              {actions}
            </div>
          )}
        </div>
        {expanded && breakdown}
      </div>
    </li>
  );
}
