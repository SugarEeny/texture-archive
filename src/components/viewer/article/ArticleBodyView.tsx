import { Link } from 'react-router-dom';
import { Button } from '../../ui/button';
import { MarkdownBody } from '../../content-article/MarkdownBody';
import type { ArticleFormat } from '../../../../server/helpers/contentArticle/articleFormat';
import type { TaResolveContext } from '../../../utils/markdown/resolveTaRef';
import type { ArticleBodyState } from '../../../hooks/viewer/useArticleBody';

interface Props {
  format: ArticleFormat | null;
  state: ArticleBodyState;
  ctx: TaResolveContext;
  editUrl: string | null;
  onClose: () => void;
}

/** 形式ごとの描き分け。生 HTML は DOM に入れない（html は案内だけ） */
export function ArticleBodyView({ format, state, ctx, editUrl, onClose }: Props) {
  if (format === 'html') {
    return <Notice message='未対応の形式です' editUrl={editUrl} onClose={onClose} />;
  }
  if (format === null || state.status === 'none' || state.status === 'missing') {
    return <Notice message='本文がありません' editUrl={editUrl} />;
  }
  if (state.status === 'loading') {
    return <p className='text-sm text-muted-foreground'>読み込み中...</p>;
  }
  if (state.status === 'error') {
    return <p className='text-sm text-destructive'>本文の読み込みに失敗しました</p>;
  }
  switch (format) {
    case 'md':
      return <MarkdownBody body={state.body} ctx={ctx} />;
    default: {
      const _exhaustive: never = format;
      return _exhaustive;
    }
  }
}

function Notice({
  message,
  editUrl,
  onClose
}: {
  message: string;
  editUrl: string | null;
  onClose?: () => void;
}) {
  return (
    <div data-testid='article-notice' className='flex flex-col items-start gap-3'>
      <p className='text-sm text-muted-foreground'>{message}</p>
      <div className='flex gap-2'>
        {editUrl && (
          <Button asChild variant='outline' size='sm'>
            <Link to={editUrl}>編集画面を開く</Link>
          </Button>
        )}
        {onClose && (
          <Button variant='outline' size='sm' onClick={onClose}>
            閉じる
          </Button>
        )}
      </div>
    </div>
  );
}
