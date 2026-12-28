import { UnifiedModal } from '../UnifiedModal';
import { Button } from '@/components/ui/button';
import type { DraftChangeSummary } from '../../utils/articleDrafts/articleDraftSummary';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** 送るもの（手元のファイル・採録の束）があるか。無ければアップロードの案内を出さない */
  hasFiles: boolean;
  onConfirm: () => void;
  /** 記事の追加 / 更新 / 削除。見出しだけで本文は含まない。0 件なら行を出さない */
  articleSummary?: DraftChangeSummary | null;
}

const ARTICLE_ROWS = [
  ['added', '追加'],
  ['updated', '更新'],
  ['removed', '削除']
] as const;

/**
 * コンテンツ作成時の「作成しますか？」確認モーダル。
 * 3種類の追加ページ (Purchase/Subscription/SocialMedia) で共有。
 */
export function ConfirmCreateDialog({
  open,
  onOpenChange,
  title,
  hasFiles,
  onConfirm,
  articleSummary
}: Props) {
  const rows = articleSummary ? ARTICLE_ROWS.filter(([k]) => articleSummary[k].length > 0) : [];
  const hasList = rows.length > 0 || articleSummary?.mainBody === true;
  return (
    <UnifiedModal
      open={open}
      onOpenChange={onOpenChange}
      closeOnBackdropClick={false}
      className='w-full sm:max-w-md p-6 space-y-4'
    >
      <div role='alertdialog' aria-modal='true'>
        <h2 className='text-lg font-semibold'>作品を作成しますか？</h2>
        <p className='text-sm text-muted-foreground mt-2'>
          「{title}」を作成します。
          {hasFiles && 'ファイルはバックグラウンドでアップロードされます。'}
        </p>
        {articleSummary && hasList && (
          <ul className='mt-2 space-y-1 text-sm text-muted-foreground'>
            {rows.map(([k, label]) => (
              <li key={k}>
                記事を{label}（{articleSummary[k].length} 件）: {articleSummary[k].join('、')}
              </li>
            ))}
            {articleSummary.mainBody && <li>記事の本文を保存</li>}
          </ul>
        )}
        <div className='flex justify-end gap-2 mt-4'>
          <Button variant='outline' onClick={() => onOpenChange(false)}>
            キャンセル
          </Button>
          <Button onClick={onConfirm}>作成する</Button>
        </div>
      </div>
    </UnifiedModal>
  );
}
