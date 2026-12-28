import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { useArticleDraftEditor } from '../../../contexts/ArticleDraftsContext';
import { mainBodyIssue } from '../../../utils/articleDrafts/readMarkdownFile';

/**
 * 本体が記事のときの右パネル（「本文」）。エディタの上に 1 行「題名 = 作品名」と「情報で編集」。
 * 題名は作品名そのもの（2 か所に持たない）ので、ここでは編集させない。
 * 本文が保存できない状態（空・上限超過）で検証に落ちたときだけ、理由を出す
 */
export function MainArticleBodyPanel({
  title,
  showIssue,
  onEditInfo,
  children
}: {
  title: string;
  /** 検証に落ちた直後か。出す理由は本文の今の値から毎回求める（直せば消える） */
  showIssue: boolean;
  onEditInfo: () => void;
  /** エディタ（元 URL・公開日時の欄なし） */
  children: ReactNode;
}) {
  const { form } = useArticleDraftEditor();
  const issue = showIssue && form ? mainBodyIssue(form.body) : null;
  return (
    <div className='flex min-h-0 flex-col gap-3'>
      <div className='flex items-center gap-2 text-sm'>
        <span className='shrink-0 text-xs font-medium text-muted-foreground'>題名</span>
        <span className='min-w-0 flex-1 truncate'>
          {title.trim() || <span className='text-muted-foreground'>作品名を入力してください</span>}
        </span>
        <span className='shrink-0 text-xs text-muted-foreground'>= 作品名</span>
        <Button type='button' variant='outline' size='sm' onClick={onEditInfo}>
          情報で編集
        </Button>
      </div>
      {issue && (
        <p role='alert' className='text-xs text-destructive'>
          {issue}
        </p>
      )}
      {children}
    </div>
  );
}
