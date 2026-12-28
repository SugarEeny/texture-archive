import { Info } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { ChoiceCardGroup } from '../common/ChoiceCardGroup';
import { COMIC_PAGE_TYPE_OPTIONS } from '../../utils/pageAttributeDisplay';
import type { ComicPageType } from '../../types/pageAttribute';

const EYEBROW = 'text-[11px] font-bold uppercase tracking-[0.08em] text-muted-foreground';

const NONE_VALUE = '__none__';

const DOUBLE_PAGE_OPTIONS = [
  { value: 'auto', label: '自動', description: '幅と高さから判定' },
  { value: 'single', label: '単独表示', description: '見開きにせず1ページで表示' },
  { value: 'pair', label: '見開き可', description: '横長でもペアにする' }
];

function doublePageToChoice(v: boolean | null): string {
  if (v === true) return 'single';
  if (v === false) return 'pair';
  return 'auto';
}

function choiceToDoublePage(choice: string): boolean | null {
  if (choice === 'single') return true;
  if (choice === 'pair') return false;
  return null;
}

interface Props {
  type: ComicPageType | null;
  onTypeChange: (v: ComicPageType | null) => void;
  doublePage: boolean | null;
  onDoublePageChange: (v: boolean | null) => void;
  bookmark: string;
  onBookmarkChange: (v: string) => void;
  /** DB 行が無く cbz 由来の値がある時だけ渡す注記文言（無ければ何も出さない） */
  cbzHint?: string | null;
}

/** ページ属性の入力欄。見出し・変更バッジ・リセットは ViewerPageAttributeModal 側が持つ（モーダルの
 * タイトル「ページ属性」と二重にならないよう、このセクション自身は見出しを描かない） */
export function PageAttributeSection({
  type,
  onTypeChange,
  doublePage,
  onDoublePageChange,
  bookmark,
  onBookmarkChange,
  cbzHint
}: Props) {
  return (
    <div className='flex flex-col gap-6'>
      <div className='space-y-2'>
        <p className={EYEBROW}>種別</p>
        <Select
          value={type ?? NONE_VALUE}
          onValueChange={(v) => onTypeChange(v === NONE_VALUE ? null : (v as ComicPageType))}
        >
          <SelectTrigger size='sm' aria-label='ページ種別' className='w-full'>
            <SelectValue placeholder='未指定' />
          </SelectTrigger>
          {/* z-[80]: UnifiedModal のカード(z-70)より前面に出す（→ frontend-conventions.md） */}
          <SelectContent className='z-[80]'>
            <SelectItem value={NONE_VALUE}>未指定</SelectItem>
            {COMIC_PAGE_TYPE_OPTIONS.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className='text-xs text-muted-foreground'>
          「表紙」だけがペアをずらします。他の種別は表示に影響しません。
        </p>
      </div>

      <div className='space-y-2'>
        <p className={EYEBROW}>単独表示</p>
        <ChoiceCardGroup
          value={doublePageToChoice(doublePage)}
          onChange={(v) => onDoublePageChange(choiceToDoublePage(v))}
          options={DOUBLE_PAGE_OPTIONS}
          columns={3}
        />
      </div>

      <div className='space-y-2'>
        <p className={EYEBROW}>章題</p>
        <input
          value={bookmark}
          onChange={(e) => onBookmarkChange(e.target.value)}
          placeholder='章のタイトル（目次に出ます）'
          className='w-full rounded-lg border border-border bg-background px-2 py-1 text-sm'
        />
      </div>

      {cbzHint && (
        <p className='flex items-center gap-2 text-xs text-muted-foreground'>
          <Info className='size-3.5 shrink-0' aria-hidden />
          {cbzHint}
        </p>
      )}
    </div>
  );
}
