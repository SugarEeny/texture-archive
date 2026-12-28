import { useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { Label } from '@/components/ui/label';
import { NativePickerInput } from './NativePickerInput';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select';
import { timePrecisionOf, truncateTime, type TimePrecision } from '../../utils/releaseDateTime';

/**
 * 日付 + 時刻の欄（見出しの行ごと）。作品の日付（PlatformDateBlock）と購入日（PurchaseInfoSection）で使う。
 * 値は `YYYY-MM-DD` か `YYYY-MM-DD HH:mm[:ss[.SSS]]`（端末の TZ）の 1 本の文字列
 * （読み書きの規則は src/utils/releaseDateTime.ts）。承認済みデザイン案 C（「日時入力の整理」）:
 * 欄が 300px 以上なら日付と時刻を 2 等分で横並び、狭ければ縦積み。細かさは見出しの行の右端。
 *
 * 時刻の細かさ（分 / 秒 / ミリ秒）は値に合わせて決まり、切り替えで細かくもできる。
 * 細かくしても値は変えず（切り替えただけで変更扱いにしない）、粗くしたら下の桁を捨てる
 * （見えない秒が裏で残らないように）。
 */

const PRECISIONS: { value: TimePrecision; label: string; step: string }[] = [
  { value: 'minute', label: '分', step: '60' },
  { value: 'second', label: '秒', step: '1' },
  { value: 'millisecond', label: 'ミリ秒', step: '0.001' }
];
const RANK: Record<TimePrecision, number> = { minute: 0, second: 1, millisecond: 2 };
/** 空の時刻欄に重ねる文字（iOS だけ見える）。細かさの桁を見せる */
const TIME_PLACEHOLDERS: Record<TimePrecision, string> = {
  minute: '--:--',
  second: '--:--:--',
  millisecond: '--:--:--.---'
};

function parseDt(v: string) {
  const [d = '', t = ''] = v.split(' ');
  return { date: d, time: t };
}
function combineDt(d: string, t: string) {
  // 時刻が空なら時刻なしのまま（00:00 で埋めない）。日付を消したら時刻も消える
  return d ? (t ? `${d} ${t}` : d) : '';
}

interface Props {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  modified?: boolean;
  onReset?: () => void;
  /** 変更ありの枠など、入力欄に足すクラス */
  inputClassName?: string;
}

export function DateTimeField({
  id,
  label,
  value,
  onChange,
  modified,
  onReset,
  inputClassName
}: Props) {
  const { date, time } = parseDt(value);
  // 人が選んだ細かさ。値の方が細かければ値に合わせる（取り込みで秒付きの値が入った時など）
  const [chosen, setChosen] = useState<TimePrecision>('minute');
  const fromValue = timePrecisionOf(time);
  const precision = RANK[fromValue] > RANK[chosen] ? fromValue : chosen;
  const step = PRECISIONS.find((p) => p.value === precision)!.step;

  const changePrecision = (next: TimePrecision) => {
    setChosen(next);
    const cut = truncateTime(time, next);
    if (cut !== time) onChange(combineDt(date, cut));
  };

  return (
    <div className='@container space-y-1.5'>
      <div className='flex items-center gap-1.5'>
        <Label htmlFor={id}>{label}</Label>
        {modified && onReset && (
          <button
            type='button'
            onClick={onReset}
            className='text-muted-foreground hover:text-foreground'
          >
            <RotateCcw size={11} />
          </button>
        )}
        <span className='grow' />
        <Select value={precision} onValueChange={(v) => changePrecision(v as TimePrecision)}>
          <SelectTrigger
            aria-label='時刻の細かさ'
            className='-my-[5px] h-6 gap-1 data-[size=default]:h-6 border-0 bg-transparent px-1 text-xs text-muted-foreground shadow-none dark:bg-transparent'
          >
            <span>細かさ</span>
            <span className='font-medium text-foreground'>
              <SelectValue />
            </span>
          </SelectTrigger>
          <SelectContent>
            {PRECISIONS.map((p) => (
              <SelectItem key={p.value} value={p.value}>
                {p.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className='grid grid-cols-1 gap-1.5 @[300px]:grid-cols-2'>
        <NativePickerInput
          kind='date'
          id={id}
          value={date}
          onChange={(v) => onChange(combineDt(v, time))}
          placeholder='年/月/日'
          className={inputClassName}
        />
        <NativePickerInput
          kind='time'
          aria-label={`${label}の時刻`}
          step={step}
          value={time}
          onChange={(v) => onChange(combineDt(date, v))}
          placeholder={TIME_PLACEHOLDERS[precision]}
          className={inputClassName}
        />
      </div>
    </div>
  );
}
