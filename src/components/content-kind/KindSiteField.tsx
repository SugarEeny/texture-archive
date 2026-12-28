import { useState } from 'react';
import { Check } from 'lucide-react';
import { SelectItem } from '@/components/ui/select';
import type { ContentKind } from '../../../server/routes/contents/kindChangeTypes';
import {
  KIND_LABEL,
  KIND_SITE_REQUIRED_MESSAGE,
  type KindSitePlatform,
  type SiteStatus
} from '../../utils/contentKindChange';
import { isPlatformSelectableFor } from '../../utils/platformSelectable';
import { ClearableSelect } from '../common/ClearableSelect';

interface Props {
  to: ContentKind;
  status: SiteStatus;
  /** 今のサイト名（未設定なら空） */
  currentName: string;
  platforms: readonly KindSitePlatform[];
  /** undefined = 今のサイトのまま / null = 未設定にする / 数値 = 選んだサイト */
  platformId: number | null | undefined;
  onChange: (id: number | undefined) => void;
  /** 移る先の種別のサイトがマスタに無いときの注記 */
  noSitesNote: string | null;
  /** フォーム全体のエラー。サイトに関する文言のときだけここに出す */
  error: string | null;
}

function Label({ children, required }: { children: string; required?: boolean }) {
  return (
    <div className='flex min-h-5 items-center'>
      <span className='text-xs font-semibold leading-4'>サイト</span>
      <span className='ml-2 text-[11px] font-medium leading-[14px] text-muted-foreground'>
        {required ? '必須' : children}
      </span>
    </div>
  );
}

/** サイトの欄。そのまま使えるなら確認だけ、使えない（選び直し）なら必須の選択 */
export function KindSiteField({
  to,
  status,
  currentName,
  platforms,
  platformId,
  onChange,
  noSitesNote,
  error
}: Props) {
  const [changing, setChanging] = useState(false);
  const label = KIND_LABEL[to];
  const required = status === 'reselect' || status === 'noSites';

  if (status === 'keep' && !changing && platformId === undefined) {
    return (
      <div className='flex flex-col gap-2'>
        <Label>任意</Label>
        <div className='flex min-h-9 items-center gap-2 text-sm font-semibold'>
          <Check size={16} className='text-muted-foreground' aria-hidden />
          {currentName}
          <span className='text-xs font-medium text-muted-foreground'>そのまま使えます</span>
          <button
            type='button'
            onClick={() => setChanging(true)}
            className='ml-auto text-xs font-medium text-primary hover:underline'
          >
            別のサイトにする
          </button>
        </div>
      </div>
    );
  }

  const candidates = platforms.filter((p) => isPlatformSelectableFor(to, p.type));
  const hint =
    status === 'reselect'
      ? `今のサイト「${currentName}」は${label}ではないので、選び直します。`
      : null;
  return (
    <div className='flex flex-col gap-2'>
      <Label required={required}>任意</Label>
      <ClearableSelect
        value={typeof platformId === 'number' ? String(platformId) : ''}
        onValueChange={(v) => onChange(Number(v))}
        onClear={() => onChange(undefined)}
        placeholder={status === 'unset' ? 'サイトを選ぶ（未設定のまま）' : `${label}のサイトを選ぶ`}
        triggerAriaLabel='サイト'
        clearAriaLabel='サイトの選択を解除'
        triggerClassName={
          error === KIND_SITE_REQUIRED_MESSAGE ? 'w-full border-destructive' : 'w-full'
        }
        contentClassName='z-[80]'
        disabled={status === 'noSites'}
      >
        {candidates.map((p) => (
          <SelectItem key={p.id} value={String(p.id)}>
            {p.name}
          </SelectItem>
        ))}
      </ClearableSelect>
      {error === KIND_SITE_REQUIRED_MESSAGE && (
        <p className='text-xs font-medium text-destructive'>{error}</p>
      )}
      {noSitesNote && <p className='text-xs font-medium text-muted-foreground'>{noSitesNote}</p>}
      {hint && <p className='text-xs font-medium text-muted-foreground'>{hint}</p>}
    </div>
  );
}
