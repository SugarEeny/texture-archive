import { useState, useEffect, useRef, useCallback } from 'react';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { SectionHeading } from './SectionHeading';
import { DateTimeField } from './DateTimeField';
import { toAcquiredAtInput } from '../../utils/releaseDateTime';
import { PriceInputGroup } from './PriceInputGroup';
import type { CreatePriceRecordInput } from '../../services/api';
import {
  PURCHASE_CURRENCIES as CURRENCIES,
  type PricePreset,
  type PurchaseCurrency as Currency
} from '../../utils/pricePreset';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select';

interface Props {
  onChange: (inputs: CreatePriceRecordInput[]) => void;
  /** 採録から流し込む金額。key が変わったときだけ写す（同じ key の再レンダーでは人の入力を守る） */
  preset?: PricePreset;
}

export function PurchaseInfoSection({ onChange, preset }: Props) {
  const [currency, setCurrency] = useState<Currency>('JPY');
  const [paidPrice, setPaidPrice] = useState('');
  const [paidBaseAmount, setPaidBaseAmount] = useState('');
  const [listPrice, setListPrice] = useState('');
  const [listBaseAmount, setListBaseAmount] = useState('');
  const [note, setNote] = useState('');
  const [acquiredAt, setAcquiredAt] = useState('');

  const isJpy = currency === 'JPY';

  // props → ローカル state の一回きりの写し。依存は値そのもの（preset のオブジェクト同一性に
  // 依存すると親の再レンダーごとに上書きされる）
  const presetKey = preset?.key;
  const presetListPrice = preset?.listPrice;
  const presetPaidPrice = preset?.paidPrice;
  const presetAcquiredAt = preset?.acquiredAt;
  const presetCurrency = preset?.currency;
  useEffect(() => {
    if (presetKey === undefined || presetCurrency === undefined) return;
    /* eslint-disable react-hooks/set-state-in-effect -- 採録の金額を鍵が変わったときだけ写す（派生ではなく一回きりの初期化） */
    setCurrency(presetCurrency);
    if (presetListPrice !== undefined) setListPrice(presetListPrice);
    if (presetPaidPrice !== undefined) setPaidPrice(presetPaidPrice);
    if (presetAcquiredAt !== undefined) setAcquiredAt(presetAcquiredAt);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [presetKey, presetListPrice, presetPaidPrice, presetAcquiredAt, presetCurrency]);

  const buildInputs = useCallback((): CreatePriceRecordInput[] => {
    const inputs: CreatePriceRecordInput[] = [];
    if (paidPrice !== '') {
      inputs.push({
        priceType: 'paid',
        price: Number(paidPrice),
        currency,
        baseAmount: paidBaseAmount !== '' ? Number(paidBaseAmount) : null,
        note: note || null,
        acquiredAt: toAcquiredAtInput(acquiredAt)
      });
    }
    if (listPrice !== '') {
      inputs.push({
        priceType: 'list',
        price: Number(listPrice),
        currency,
        baseAmount: listBaseAmount !== '' ? Number(listBaseAmount) : null,
        note: note || null,
        acquiredAt: toAcquiredAtInput(acquiredAt)
      });
    }
    return inputs;
  }, [currency, paidPrice, paidBaseAmount, listPrice, listBaseAmount, note, acquiredAt]);

  const isMountedRef = useRef(false);
  useEffect(() => {
    if (!isMountedRef.current) {
      isMountedRef.current = true;
      return;
    }
    onChange(buildInputs());
  }, [buildInputs, onChange]);

  return (
    <div className='py-5 space-y-4'>
      <SectionHeading>購入情報</SectionHeading>

      <div className='space-y-1.5'>
        <Label htmlFor='currency'>決済通貨</Label>
        {/* 常に JPY か USD のどちらかで、空値が無い。× を出す ClearableSelect ではなく素の Select */}
        <Select value={currency} onValueChange={(v) => setCurrency(v as Currency)}>
          <SelectTrigger id='currency' className='w-32'>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {CURRENCIES.map((c) => (
              <SelectItem key={c} value={c}>
                {c}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className='flex gap-4'>
        <PriceInputGroup
          idPrefix='paid'
          label='購入価格'
          price={paidPrice}
          baseAmount={paidBaseAmount}
          isJpy={isJpy}
          onPriceChange={setPaidPrice}
          onBaseAmountChange={setPaidBaseAmount}
          note={
            // 値の出所だけ添える。**記録されるのは欄に入っている値そのもの**なので、
            // 「保存すると何が起きるか」の説明は要らない（書き手はフォームだけ）
            preset?.fromPurchase && (
              <p className='text-xs text-muted-foreground'>
                採録の購入履歴（{preset.fromPurchase.purchasedAtLabel}）の支払額です
              </p>
            )
          }
        />
        <div className='w-px bg-border self-stretch' />
        <PriceInputGroup
          idPrefix='list'
          label='定価'
          price={listPrice}
          baseAmount={listBaseAmount}
          isJpy={isJpy}
          onPriceChange={setListPrice}
          onBaseAmountChange={setListBaseAmount}
        />
      </div>

      <div className='grid grid-cols-1 gap-4 @[400px]:grid-cols-2'>
        <div className='space-y-1.5'>
          <Label htmlFor='note'>メモ</Label>
          <Input
            id='note'
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder='例: セール50%オフ'
          />
        </div>
        <DateTimeField id='acquiredAt' label='購入日' value={acquiredAt} onChange={setAcquiredAt} />
      </div>
    </div>
  );
}
