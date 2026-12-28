import { Search, X } from 'lucide-react';
import { isImeKeyEvent } from '../../../utils/imeGuard';
import type { SearchHit } from '../../../utils/document/searchText';

interface DocumentSearchPanelProps {
  open: boolean;
  onClose: () => void;
  query: string;
  onQueryChange: (query: string) => void;
  hits: SearchHit[];
  activeIndex: number;
  onRun: () => void;
  onSelect: (index: number) => void;
}

/** 作品内テキスト検索パネル（サイドスライド）。ヒット一覧タップで本文へジャンプ。 */
export function DocumentSearchPanel({
  open,
  onClose,
  query,
  onQueryChange,
  hits,
  activeIndex,
  onRun,
  onSelect
}: DocumentSearchPanelProps) {
  if (!open) return null;
  // 地は「スクリム」でなく本文を隠す遮蔽面なので --on-art-scrim(0.62) には寄せず bg-black/90 のまま
  return (
    <div className='fixed inset-y-0 right-0 z-40 flex w-full max-w-sm flex-col border-l border-on-art-fg/10 bg-black/90 text-on-art-fg pt-[var(--viewer-safe-top,0px)]'>
      <div className='flex items-center gap-2 p-3 border-b border-on-art-fg/10'>
        <Search className='size-4 shrink-0 text-on-art-fg/60' />
        <input
          type='search'
          role='searchbox'
          value={query}
          autoFocus
          placeholder='作品内を検索'
          onChange={(e) => onQueryChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !isImeKeyEvent(e)) onRun();
          }}
          className='flex-1 bg-transparent text-sm outline-none'
        />
        <button
          type='button'
          aria-label='閉じる'
          onClick={onClose}
          className='p-1 rounded-sm hover:bg-on-art-fg/10'
        >
          <X className='size-4' />
        </button>
      </div>
      <div className='px-3 py-2 text-xs text-on-art-fg/50'>{hits.length} 件</div>
      <ul className='flex-1 overflow-y-auto text-sm'>
        {hits.map((hit, i) => (
          // content-visibility: オフスクリーン行の layout/paint を遅延（高さは py-2 16px + text-sm 行高 20px ≒ 36px）
          <li
            key={hit.offset}
            className='[content-visibility:auto] [contain-intrinsic-size:auto_36px]'
          >
            <button
              type='button'
              onClick={() => onSelect(i)}
              aria-current={i === activeIndex}
              className={`block w-full text-start px-3 py-2 hover:bg-on-art-fg/5 ${
                i === activeIndex ? 'bg-on-art-fg/10' : ''
              }`}
            >
              {hit.context}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
