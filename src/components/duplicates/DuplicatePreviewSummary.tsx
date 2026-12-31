import { useRevealOnChange } from '@/hooks/useRevealOnChange';
import { formatSize } from '@/utils/fileUtils';
import type { DuplicateFileSourcePreview, DuplicateMergePreview } from '@/types/duplicates';

interface Props {
  linkPreview: DuplicateFileSourcePreview | null;
  mergePreview: DuplicateMergePreview | null;
}

/** 下見の件数。**実行ボタンが有効になる根拠**なので、0 件の項目も省かず出す */
export function DuplicatePreviewSummary({ linkPreview, mergePreview }: Props) {
  const ref = useRevealOnChange<HTMLDivElement>(linkPreview ?? mergePreview);
  if (linkPreview !== null && linkPreview.ok) {
    return (
      <div
        ref={ref}
        data-testid='duplicate-preview-summary'
        className='space-y-1 rounded-lg border border-border bg-muted p-3 text-sm'
      >
        <p>
          解放されるストレージ <strong>{formatSize(linkPreview.freedBytes)}</strong> ・ ファイル{' '}
          {linkPreview.fileCount} 件を削除
        </p>
        <p className='text-xs text-muted-foreground'>
          進捗 {linkPreview.progressCount} 件 / ブックマーク {linkPreview.bookmarkCount} 件 / 注釈{' '}
          {linkPreview.annotationCount} 件が対象
        </p>
      </div>
    );
  }

  if (mergePreview === null || !mergePreview.ok) return null;
  const c = mergePreview.counts;
  return (
    <div
      ref={ref}
      data-testid='duplicate-preview-summary'
      className='space-y-1 rounded-lg border border-border bg-muted p-3 text-sm'
    >
      <p>
        消える側から移るもの: 購入記録 <strong>{c.priceRecords}</strong> 件 / ブックマーク{' '}
        {c.bookmarks} 件 / 進捗 {c.progress} 件 / 閲覧履歴 {c.viewSessions} 件
      </p>
      <p className='text-xs text-muted-foreground'>
        マイリスト {c.listItems} 件 / 記事 {c.articles} 件 / 関連付け {c.relations} 件 / タグ{' '}
        {c.tags} 件 / クリエイター {c.creators} 件
      </p>
      <p className='text-xs text-muted-foreground'>
        ファイル {c.files} 件と注釈 {c.annotations} 件は削除
      </p>
    </div>
  );
}
