import type { ReactNode } from 'react';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';

// 金額 1 種（購入価格 / 定価）の入力欄。金額と円換算を縦に積む。
// 円換算は決済通貨が JPY なら price がそのまま基準額になるので disabled にする。

interface Props {
  idPrefix: string;
  label: string;
  price: string;
  baseAmount: string;
  isJpy: boolean;
  onPriceChange: (v: string) => void;
  onBaseAmountChange: (v: string) => void;
  /** 金額欄の下に添える案内。無ければ何も出さない */
  note?: ReactNode;
}

export function PriceInputGroup({
  idPrefix,
  label,
  price,
  baseAmount,
  isJpy,
  onPriceChange,
  onBaseAmountChange,
  note
}: Props) {
  return (
    <div className='flex-1 space-y-2'>
      <div className='space-y-1.5'>
        <Label htmlFor={`${idPrefix}Price`}>{label}</Label>
        <Input
          id={`${idPrefix}Price`}
          type='number'
          min='0'
          step='1'
          value={price}
          onChange={(e) => onPriceChange(e.target.value)}
        />
        {note}
      </div>
      <div className='space-y-1.5'>
        <Label htmlFor={`${idPrefix}BaseAmount`}>円換算</Label>
        <div className='flex items-center border rounded-xl overflow-hidden focus-within:ring-1 focus-within:ring-ring has-disabled:opacity-50'>
          <Input
            id={`${idPrefix}BaseAmount`}
            type='number'
            min='0'
            step='1'
            value={baseAmount}
            onChange={(e) => onBaseAmountChange(e.target.value)}
            disabled={isJpy}
            className='border-0 focus-visible:ring-0 flex-1'
          />
          <span className='px-2 text-sm text-muted-foreground border-l bg-muted self-stretch flex items-center'>
            JPY
          </span>
        </div>
      </div>
    </div>
  );
}
