import { Ban, SearchX } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { BrandSpinner } from '@/components/common/BrandSpinner';

interface Props {
  kind: 'candidates' | 'dismissed' | 'loading';
  onRescan?: () => void;
}

/**
 * 重複整理の空状態（§7.8: アイコン 28px stroke 1.5 + 見出し + 説明 + ボタン1つまで）。
 * `candidates` / `dismissed` は母集団が違うので見出し・説明を分ける
 * （0 件を「まだ走査していない」と誤読させない）。
 */
export function DuplicateEmptyState({ kind, onRescan }: Props) {
  if (kind === 'loading') {
    return (
      <div role='status' className='flex flex-col items-center gap-2 py-8 text-center'>
        <BrandSpinner size={28} className='text-muted-foreground' />
        <p className='text-sm font-medium'>スキャン中…</p>
        <p className='text-xs text-muted-foreground'>索引から候補を作成中</p>
      </div>
    );
  }

  if (kind === 'dismissed') {
    return (
      <div className='flex flex-col items-center gap-2 py-8 text-center'>
        <Ban size={28} strokeWidth={1.5} className='text-muted-foreground' aria-hidden />
        <p className='text-sm font-medium'>却下したペアなし</p>
        <p className='text-xs text-muted-foreground'>候補で「却下」した組がここに残ります</p>
      </div>
    );
  }

  return (
    <div className='flex flex-col items-center gap-2 py-8 text-center'>
      <SearchX size={28} strokeWidth={1.5} className='text-muted-foreground' aria-hidden />
      <p className='text-sm font-medium'>重複の候補なし</p>
      <p className='text-xs text-muted-foreground'>ハッシュ未計算の作品は候補に出ません</p>
      {onRescan && (
        <Button variant='outline' size='sm' onClick={onRescan}>
          再スキャン
        </Button>
      )}
    </div>
  );
}
