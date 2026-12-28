import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { usePendingPaymentCount } from '../../../hooks/inbox/payments/usePendingPaymentCount';

interface Props {
  /** ボタンの文言（入口 1 は「決済の取り込み」、入口 3 は「決済から取り込む」） */
  label: string;
  /** 件数の見せ方。badge = 文言の右に丸いバッジ（入口 1）/ paren = 「文言（N）」（入口 3。デザインどおり） */
  countStyle?: 'badge' | 'paren';
}

/**
 * 決済の取り込みページ（`/inbox/creators`）への入口。メタデータ取り込みとサブスク契約の見出しに置く
 * （サイドバーには置かない）。件数は未取り込みの決済の数で、**補助情報**なので null（取得失敗・取得前）
 * と 0 のときは出さない。
 */
export function PaymentsImportEntryButton({ label, countStyle = 'badge' }: Props) {
  const { count } = usePendingPaymentCount();
  const shown = count !== null && count > 0 ? count : null;
  return (
    <Button asChild variant='outline' size='sm' className='shrink-0'>
      <Link to='/inbox/creators'>
        {shown !== null && countStyle === 'paren' ? `${label}（${shown}）` : label}
        {shown !== null && countStyle === 'badge' && (
          <span
            data-testid='payments-entry-count'
            className='ml-1 inline-flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-muted px-1 text-[11px] font-semibold tabular-nums text-muted-foreground'
          >
            {shown}
          </span>
        )}
      </Link>
    </Button>
  );
}
