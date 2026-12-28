import { FileText } from 'lucide-react';
import { useArticleDraftEditor } from '../../../contexts/ArticleDraftsContext';

/**
 * 本体が記事のときの左列（「情報」）。ファイル一覧の代わりに `.md` 1 件の行と注記を出す。
 * 字数は編集中の本文から読む（情報を見ている間は打鍵が無いので、再レンダーは問題にならない）。
 * @param sizeLabel 右端の文言。追加ページは「未アップロード」、編集ページは保存済みの大きさ
 */
export function MainArticleFileRow({ sizeLabel }: { sizeLabel: string }) {
  const { form } = useArticleDraftEditor();
  return (
    <div className='flex flex-col gap-3 rounded-xl border border-border bg-card p-3'>
      <div className='flex items-center gap-2'>
        <FileText className='size-4 shrink-0 text-muted-foreground' aria-hidden='true' />
        <span className='min-w-0 flex-1 truncate text-sm font-medium'>article.md</span>
        {form && (
          <span className='shrink-0 text-xs text-muted-foreground'>
            {form.body.length.toLocaleString('en-US')} 字
          </span>
        )}
        <span className='shrink-0 text-xs text-muted-foreground'>{sizeLabel}</span>
      </div>
      <p className='text-xs text-muted-foreground'>
        記事の本文は 1 つの .md ファイル。ほかの形式のファイルは持てません
      </p>
    </div>
  );
}
