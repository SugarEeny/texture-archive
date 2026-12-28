import { TriangleAlert } from 'lucide-react';

interface Props {
  detached: { planName: string | null; priceRecordCount: number };
}

/** 「外れるもの」の警告枠。外れるものが無ければ出さない（警告は枠で表す） */
export function KindDetachNotice({ detached }: Props) {
  const { planName, priceRecordCount } = detached;
  if (!planName && priceRecordCount === 0) return null;
  return (
    <div className='flex flex-col gap-2 rounded-xl border border-warning p-3'>
      <div className='flex items-center gap-2 text-xs font-semibold leading-4 text-warning'>
        <TriangleAlert size={16} aria-hidden />
        外れるもの
      </div>
      <ul className='flex flex-col gap-1 text-xs font-medium leading-4'>
        {planName && (
          <li>
            プランの紐付け
            <span className='ml-2 inline-block text-muted-foreground'>「{planName}」</span>
          </li>
        )}
        {priceRecordCount > 0 && (
          <li>
            価格記録 {priceRecordCount} 件の「期限」と「プラン」
            <span className='ml-2 inline-block text-muted-foreground'>金額と日付は残ります</span>
          </li>
        )}
      </ul>
    </div>
  );
}
