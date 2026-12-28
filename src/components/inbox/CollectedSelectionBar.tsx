import { useEffect, useRef } from 'react';
import { X, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DESTRUCTIVE_OUTLINE_CLASS } from '../common/destructiveStyles';

interface Props {
  selectedCount: number;
  onClear: () => void;
  onSelectAll: () => void;
  onDelete: () => void;
}

/**
 * 採録一覧の選択バー。**ページ見出し行（「メタデータ取り込み」+ 一括反映）と差し替わる**
 * 形で出す（作品一覧の `contents/SelectionModeBar` と同じ作法。承認済みデザイン案 A）。
 *
 * 高さを見出し行と同じ 40px に固定してあるのは、差し替わった瞬間に下の帯が動かないため。
 * 「すべて選択」が選ぶのは**読み込み済みの行だけ**で、無限読み込みの未取得分は含まない
 * （件数は隣の「N件選択中」が実数で言う）。
 *
 * 出た時点で × にフォーカスを移す。押した「選択」（PC のボタン / SP の「⋯」）はこの帯と入れ替わりに
 * 消えるので、放っておくとフォーカスが body に落ちてキーボードで現在地を見失う。
 */
export function CollectedSelectionBar({ selectedCount, onClear, onSelectAll, onDelete }: Props) {
  const clearRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    clearRef.current?.focus();
  }, []);
  return (
    <div className='flex h-10 items-center gap-3'>
      <Button
        type='button'
        variant='ghost'
        size='icon'
        ref={clearRef}
        aria-label='選択解除'
        onClick={onClear}
        className='shrink-0'
      >
        <X size={16} />
      </Button>

      <span className='shrink-0 text-sm font-medium tabular-nums'>{selectedCount}件選択中</span>

      <div className='ml-auto flex items-center gap-2'>
        <Button type='button' variant='outline' size='sm' onClick={onSelectAll}>
          すべて選択
        </Button>
        <Button
          type='button'
          variant='outline'
          size='sm'
          onClick={onDelete}
          disabled={selectedCount === 0}
          className={DESTRUCTIVE_OUTLINE_CLASS}
        >
          <Trash2 size={14} />
          削除
        </Button>
      </div>
    </div>
  );
}
