import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { CheckCard } from '@/components/common/CheckCard';
import type { ApplyFieldSwitches } from '../../../services/api/inboxApplyApi';
import { BASIC_FIELD_KEYS } from '../../../hooks/inbox/useApplyPlan';
import { NEUTRAL_RELEASE_DATE_LABEL } from '../../../utils/releaseDateLabel';

// 反映する項目のスイッチ。基本情報は親（一括）＋子（個別）の2段で、
// それ以外は単独。既定は全部 ON。上書き（モード）はここでは扱わない
// （`ApplyModeSection` へ移った）。

const BASIC_LABELS: Record<(typeof BASIC_FIELD_KEYS)[number], string> = {
  title: '題名',
  publisher: 'サークル / 作者',
  series: 'シリーズ',
  volNumber: '巻数',
  // 複数プラットフォームの採録を一括反映する画面なので種別が混ざる → 中立語
  releaseDate: NEUTRAL_RELEASE_DATE_LABEL,
  url: '商品ページ URL',
  contentType: '作品形式',
  maturityRating: 'レーティング'
};

const OTHER_FIELDS: { key: keyof ApplyFieldSwitches; label: string; note?: string }[] = [
  { key: 'tags', label: 'タグ', note: '追加のみ' },
  { key: 'creators', label: 'クレジット', note: '追加のみ' },
  { key: 'price', label: '金額', note: '購入価格・定価' },
  { key: 'description', label: '説明文' },
  { key: 'thumbnail', label: 'サムネイル' }
];

interface Props {
  fields: ApplyFieldSwitches;
  onFieldsChange: (next: ApplyFieldSwitches) => void;
}

export function ApplyFieldsPanel({ fields, onFieldsChange }: Props) {
  const basicOn = BASIC_FIELD_KEYS.filter((k) => fields[k]).length;
  const allBasic = basicOn === BASIC_FIELD_KEYS.length;
  const toggleAllBasic = (next: boolean) => {
    const patch = Object.fromEntries(BASIC_FIELD_KEYS.map((k) => [k, next]));
    onFieldsChange({ ...fields, ...patch });
  };

  return (
    <section className='space-y-2'>
      <p className='text-[11px] font-bold uppercase tracking-[0.08em] text-muted-foreground'>
        反映する項目
      </p>

      <div className='flex flex-col gap-2 rounded-xl border border-border p-3'>
        <div className='flex items-center gap-2.5'>
          <Checkbox
            id='apply-basic-all'
            checked={allBasic ? true : basicOn > 0 ? 'indeterminate' : false}
            onCheckedChange={(next) => toggleAllBasic(next === true)}
          />
          <Label htmlFor='apply-basic-all' className='text-sm font-semibold'>
            基本情報
          </Label>
          <span className='ml-auto text-[11px] font-medium tabular-nums text-muted-foreground'>
            {basicOn} / {BASIC_FIELD_KEYS.length}
          </span>
        </div>
        <div className='grid grid-cols-2 gap-2'>
          {BASIC_FIELD_KEYS.map((key) => (
            <CheckCard
              key={key}
              id={`apply-field-${key}`}
              label={BASIC_LABELS[key]}
              checked={fields[key]}
              onCheckedChange={(next) => onFieldsChange({ ...fields, [key]: next })}
              dense
            />
          ))}
        </div>
      </div>

      <div className='grid grid-cols-2 gap-2'>
        {OTHER_FIELDS.map(({ key, label, note }) => (
          <CheckCard
            key={key}
            id={`apply-field-${key}`}
            label={label}
            note={note}
            checked={fields[key]}
            onCheckedChange={(next) => onFieldsChange({ ...fields, [key]: next })}
          />
        ))}
      </div>
    </section>
  );
}
