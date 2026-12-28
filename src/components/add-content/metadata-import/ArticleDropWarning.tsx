// 記事本文カードの直下（CheckCard の外、兄弟）に出す「記事の参照が取り込まれない」警告。
// 警告色は枠と文字だけで面は敷かない。記事本文を取り込まないときは 1 行だけ。

import { Button } from '@/components/ui/button';
import { COLLECTED_FILE_KIND_LABELS } from '../../../utils/collected/collectedFileSetView';
import type { ArticleDropItem } from './buildArticleDropView';

interface Props {
  items: readonly ArticleDropItem[];
  skipped: boolean;
  onJump: (setId: number) => void;
}

export function ArticleDropWarning({ items, skipped, onJump }: Props) {
  if (skipped) {
    return (
      <p data-testid='article-skipped' className='px-1 text-xs font-medium text-muted-foreground'>
        記事本文は取り込みません
      </p>
    );
  }
  if (items.length === 0) return null;
  return (
    <ul className='flex flex-col gap-1.5' data-testid='article-drop-warning'>
      {items.map((item) => (
        <li
          key={`${item.kind}-${item.text}`}
          className='flex items-center justify-between gap-2 rounded-lg border border-warning px-3 py-2 text-xs text-warning'
        >
          <span>{item.text}</span>
          <Button
            type='button'
            variant='ghost'
            size='sm'
            className='shrink-0'
            onClick={() => onJump(item.setId)}
          >
            {COLLECTED_FILE_KIND_LABELS[item.kind].label}の束へ
          </Button>
        </li>
      ))}
    </ul>
  );
}
