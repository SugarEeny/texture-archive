import { ChoiceCardGroup } from '../common/ChoiceCardGroup';

const UNSET_VALUE = 'unset';

const OPTIONS = [
  {
    value: UNSET_VALUE,
    label: '未設定',
    description: 'ユーザー設定または cbz の ComicInfo に従う'
  },
  { value: 'rtl', label: '右綴じ', description: '日本の漫画など。右から左へ読む' },
  { value: 'ltr', label: '左綴じ', description: '洋書や横書きなど。左から右へ読む' }
];

interface Props {
  value: 'rtl' | 'ltr' | null;
  onChange: (v: 'rtl' | 'ltr' | null) => void;
}

/** 作品そのものの綴じ方向（Content.readingDirection）を設定する ChoiceCardGroup。 */
export function ContentDirectionField({ value, onChange }: Props) {
  return (
    <div className='space-y-2'>
      <ChoiceCardGroup
        label='この作品の綴じ方向'
        value={value ?? UNSET_VALUE}
        onChange={(v) => onChange(v === UNSET_VALUE ? null : (v as 'rtl' | 'ltr'))}
        options={OPTIONS}
      />
      <p className='text-xs text-muted-foreground'>
        この作品を開いたとき、綴じ方向の優先に従って初期値として使われます（ユーザー設定は上書きしません）。
      </p>
    </div>
  );
}
