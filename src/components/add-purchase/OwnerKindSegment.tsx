import { Fragment } from 'react';
import { cn } from '@/lib/utils';
import { PURCHASE_OWNER_LABEL, type PurchaseOwnerKind } from '../../utils/purchaseOwner';

interface Props {
  value: PurchaseOwnerKind;
  onChange: (kind: PurchaseOwnerKind) => void;
}

const KINDS: PurchaseOwnerKind[] = ['publisher', 'author'];

/**
 * ラベル行に収まる枠なしの「サークル / 作者」切り替え（高さ 20px = Label と同じ行高）。
 * 枠を持たないので隣の欄のラベル行と高さが揃い、入力欄の上端がずれない。
 * 選択中は primary-soft の面 + primary の文字だけ。変更ありは入力欄の枠と ↺ で示す
 */
export function OwnerKindSegment({ value, onChange }: Props) {
  return (
    <div role='radiogroup' aria-label='入力する種類' className='inline-flex items-center gap-1'>
      {KINDS.map((kind, i) => {
        const on = kind === value;
        return (
          <Fragment key={kind}>
            {i > 0 && (
              <span aria-hidden='true' className='text-xs text-muted-foreground'>
                /
              </span>
            )}
            <button
              type='button'
              role='radio'
              aria-checked={on}
              onClick={() => onChange(kind)}
              className={cn(
                'h-5 rounded-sm px-1.5 text-sm font-medium leading-5',
                on
                  ? 'bg-primary-soft font-semibold text-primary'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              {PURCHASE_OWNER_LABEL[kind]}
            </button>
          </Fragment>
        );
      })}
    </div>
  );
}
