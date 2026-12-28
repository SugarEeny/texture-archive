/**
 * ComicInfoPreviewModal の footer。cbz への書き込み操作を idle → confirm → writing → done/error の
 * 段で切り替える（入れ子モーダルにしない。`RestoreConfirmDialog` の確認段と同じ流儀）。
 * `useDirectionOnOpen` と同様、状態機械はまるごと 1 オブジェクトで受ける（このコンポーネント専用フックは持たない）。
 */
import { BrandSpinner } from '@/components/common/BrandSpinner';
import { CheckCard } from '../common/CheckCard';
import type { useComicInfoWrite } from '../../hooks/useComicInfoWrite';
import type { ComicInfoExisting } from '../../types/comicInfo';

interface Props {
  existing: ComicInfoExisting;
  write: ReturnType<typeof useComicInfoWrite>;
}

const CONFIRM_TEXT =
  'cbz を作り直して ComicInfo.xml を差し替えます。既存の ComicInfo.xml は置き換わります。';
const WARNING_BOX = 'rounded-lg border border-warning px-3 py-2 text-xs text-warning';
const GHOST_BUTTON = 'text-sm text-muted-foreground hover:text-foreground px-3 py-1';
const PRIMARY_BUTTON = 'rounded-lg bg-primary text-primary-foreground px-4 py-1 text-sm';

export function ComicInfoWriteFooter({ existing, write }: Props) {
  const { phase, overwriteForeign, notice, error, begin, cancel, setOverwriteForeign, reset } =
    write;

  if (phase === 'idle') {
    return (
      <div className='flex justify-end'>
        <button type='button' onClick={begin} className={PRIMARY_BUTTON}>
          cbz に書き込む
        </button>
      </div>
    );
  }

  if (phase === 'confirm') {
    const needsCheck = existing === 'foreign' && !overwriteForeign;
    return (
      <div className='space-y-2'>
        <p className={WARNING_BOX}>{CONFIRM_TEXT}</p>
        {existing === 'foreign' && (
          <CheckCard
            id='comic-info-overwrite-foreign'
            label='他のツールが作った ComicInfo.xml を上書きする'
            checked={overwriteForeign}
            onCheckedChange={setOverwriteForeign}
          />
        )}
        {notice && <p className={WARNING_BOX}>{notice}</p>}
        <div className='flex justify-end gap-2'>
          <button type='button' onClick={cancel} className={GHOST_BUTTON}>
            キャンセル
          </button>
          <button
            type='button'
            onClick={write.write}
            disabled={needsCheck}
            className={`${PRIMARY_BUTTON} disabled:opacity-50`}
          >
            書き込む
          </button>
        </div>
      </div>
    );
  }

  if (phase === 'writing') {
    return (
      <p className='flex items-center gap-2 text-sm text-muted-foreground'>
        <BrandSpinner size={14} />
        書き込んでいます…
      </p>
    );
  }

  if (phase === 'done') {
    return <p className='text-xs text-muted-foreground'>書き込みました</p>;
  }

  return (
    <div className='flex items-center justify-between gap-2'>
      <p className='text-xs text-destructive'>{error}</p>
      <button type='button' onClick={reset} className={GHOST_BUTTON}>
        戻る
      </button>
    </div>
  );
}
