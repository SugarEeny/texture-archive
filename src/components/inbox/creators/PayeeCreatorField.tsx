import { memo } from 'react';
import { Button } from '@/components/ui/button';
import { PayeeCreatorSelect } from './PayeeCreatorSelect';
import { quickCreateName } from '../../../utils/creators/creatorCandidates';
import type { CreatorCandidateDto } from '../../../../server/helpers/inbox/payments/paymentDtoTypes';

interface Props {
  payeeName: string;
  selected: { id: number; label: string } | null;
  /** 状態タグの文言（覚えた対応 / 名前で一致 / 未対応）。決め方は呼び出し側 */
  tag: string;
  candidates: readonly CreatorCandidateDto[];
  creators: readonly { id: number; name: string; distinguishingText: string | null }[];
  onSelect: (id: number) => void;
  /** 「クリエイターを作る」。作る処理は呼び出し側（ページ）。省略するとリンクごと出さない */
  onCreateCreator?: () => void;
  disabled?: boolean;
  /** 見出しの文言。既定は「クリエイター」 */
  label?: string;
}

/**
 * 右ペインの「クリエイター」欄（見出し + セレクト + 状態タグ + 作るリンク）。
 * 未対応（未選択）のときだけリンクが `「名前」でクリエイターを作る`、選択済みなら `クリエイターを作る`
 * （同名別人で作り直したいとき）。未選択のときは確定できないので、リンクを枠付きのボタンにして目立たせる。
 */
export const PayeeCreatorField = memo(function PayeeCreatorField({
  payeeName,
  selected,
  tag,
  candidates,
  creators,
  onSelect,
  onCreateCreator,
  disabled = false,
  label = 'クリエイター'
}: Props) {
  // 名前だけで作る（押すとその名前で作成）のは、未選択で同じ名前の候補が無いときだけ。
  // それ以外は空のダイアログを開くので、名前を前置しない
  const newName = selected === null ? quickCreateName(payeeName, candidates) : null;
  return (
    <div className='flex flex-col gap-1.5'>
      <span className='text-[11px] font-bold uppercase tracking-[0.08em] text-muted-foreground'>
        {label}
      </span>
      <div className='flex flex-wrap items-center gap-2'>
        <div className='min-w-48 flex-1'>
          <PayeeCreatorSelect
            selected={selected}
            candidates={candidates}
            creators={creators}
            onSelect={onSelect}
            disabled={disabled}
          />
        </div>
        <span className='inline-flex h-5.5 shrink-0 items-center rounded-full bg-muted px-2 text-[11px] font-medium text-muted-foreground'>
          {tag}
        </span>
        {onCreateCreator &&
          (selected === null ? (
            <Button
              type='button'
              variant='outline'
              size='sm'
              disabled={disabled}
              onClick={onCreateCreator}
              className='shrink-0'
            >
              {newName !== null ? `「${newName}」でクリエイターを作る` : 'クリエイターを作る'}
            </Button>
          ) : (
            <button
              type='button'
              disabled={disabled}
              onClick={onCreateCreator}
              className='shrink-0 text-sm text-primary hover:underline disabled:opacity-60'
            >
              クリエイターを作る
            </button>
          ))}
      </div>
    </div>
  );
});
