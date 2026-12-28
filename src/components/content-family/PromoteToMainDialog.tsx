import { ArrowDown, ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DialogTitle } from '@/components/ui/dialog';
import { UnifiedModal } from '../UnifiedModal';
import { PromoteFamilyList } from './PromoteFamilyList';
import { buildPromotePreview } from '../../utils/promotePreview';
import type { PromoteRequest } from '../../hooks/contents/usePromoteToMain';

interface Props {
  request: PromoteRequest | null;
  submitting: boolean;
  error: string | null;
  /** 入れ替えは成功したが本文を張り替えられなかった記事の数。0 でなければ警告だけを出して閉じさせる */
  failedCount?: number;
  onConfirm: () => void;
  onClose: () => void;
}

function InfoBox({ heading, items }: { heading: string; items: string[] }) {
  return (
    <div className='flex-1 space-y-1 rounded-lg border border-border p-3'>
      <span className='text-xs font-semibold text-muted-foreground'>{heading}</span>
      <ul className='list-disc space-y-0.5 pl-4 text-sm'>
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </div>
  );
}

/**
 * 「本体にする」の確認。バリアントを本体にし、今の本体をバリアントにする（家族の情報は交換される）。
 * 入れ替え前後の並びと、移るもの / 残るものを見せる。
 */
export function PromoteToMainDialog({
  request,
  submitting,
  error,
  failedCount = 0,
  onConfirm,
  onClose
}: Props) {
  const preview = request ? buildPromotePreview(request.items, request.targetId) : null;
  if (!request || !preview) return null;
  const { newMainName, oldMainName } = preview;

  return (
    <UnifiedModal
      open
      onOpenChange={(open) => !open && onClose()}
      closeOnBackdropClick={!submitting}
      className='flex max-h-full w-full flex-col sm:max-w-[640px]'
    >
      <div className='space-y-1 border-b border-border px-6 py-4'>
        <DialogTitle className='text-lg font-semibold'>
          「{newMainName}」を本体にしますか？
        </DialogTitle>
        <p className='text-sm text-muted-foreground'>
          現在の本体「{oldMainName}」は差分 1 になります
        </p>
      </div>

      <div className='min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-4'>
        <div className='flex flex-col items-stretch gap-2 sm:flex-row sm:items-center'>
          <PromoteFamilyList heading='入れ替え前' rows={preview.before} />
          <ArrowRight className='hidden size-5 shrink-0 text-muted-foreground sm:block' />
          <ArrowDown className='size-5 shrink-0 self-center text-muted-foreground sm:hidden' />
          <PromoteFamilyList heading='入れ替え後' rows={preview.after} />
        </div>

        <div className='flex flex-col gap-2 sm:flex-row'>
          <InfoBox
            heading={`「${newMainName}」へ移るもの`}
            items={['題名・購入情報・価格', 'タグ・作者・シリーズ・評価']}
          />
          <InfoBox
            heading='各作品に残るもの'
            items={['作品ファイル', '記事の本文', '題名は差分のラベルになります']}
          />
        </div>

        <div className='space-y-1 text-sm text-muted-foreground'>
          <p>
            <b className='text-foreground'>元に戻せます。</b>
            もう一度「本体にする」で戻せますが、移した情報は戻す時点の値になります（途中で編集した内容は残ります）。
          </p>
          <p>一覧のカードは「{newMainName}」のサムネイルと作品形式で表示されます。</p>
        </div>

        {error && (
          <p
            role='alert'
            className='rounded-lg border border-destructive px-3 py-2 text-sm text-destructive'
          >
            {error}
          </p>
        )}
        {failedCount > 0 && (
          <p
            role='status'
            className='rounded-lg border border-warning px-3 py-2 text-sm text-warning'
          >
            入れ替えは完了しました。ただし記事 {failedCount}{' '}
            件の本文の参照を張り替えられませんでした。該当の記事を開いて、画像が表示されるか確認してください。
          </p>
        )}
      </div>

      <div className='flex justify-end gap-2 border-t border-border px-6 py-4'>
        {failedCount > 0 ? (
          <Button onClick={onClose}>閉じる</Button>
        ) : (
          <>
            <Button variant='outline' onClick={onClose} disabled={submitting}>
              キャンセル
            </Button>
            <Button onClick={onConfirm} disabled={submitting}>
              {submitting ? '入れ替え中…' : '本体にする'}
            </Button>
          </>
        )}
      </div>
    </UnifiedModal>
  );
}
