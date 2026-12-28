// 取り込みダイアログの作品ファイル（束）の 1 行（承認済みキャンバス 1-A）。
// 状態は持たず、`ResolvedFilesChoiceRow`（collectedFilesChoice.ts）を描くだけ。
// ラジオはチェックボックスの <label> に入れない（入れるとラジオを押しただけでチェックが反転する）。
// 選ばれた行の面は `has-data-[state=checked]` ではなく行の `data-checked` で敷く（中のラジオにも当たるため）。

import { RadioGroupItem } from '@/components/ui/radio-group';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select';
import { SquareThumb } from '../../common/SquareThumb';
import { contentTypeStatsLabel } from '../../stats/statsLabels';
import { COLLECTED_FILE_KIND_ICONS } from '../../../utils/collected/collectedFileKindIcons';
import { COLLECTED_FILE_KIND_LABELS } from '../../../utils/collected/collectedFileSetView';
import type { ResolvedFilesChoiceRow } from '../../../utils/collected/collectedFilesChoice';
import { formatSize } from '../../../utils/fileUtils';
import type { ArticleRowInfo } from './buildArticleDropView';

const STATUS_LABELS: Record<ResolvedFilesChoiceRow['status'], string> = {
  ready: '完了',
  receiving: '受信中',
  imported: '取り込み済み'
};

export interface RowNote {
  tone: 'muted' | 'warning';
  text: string;
  testId?: string;
}

const NOTE_CLASS = {
  muted: 'mt-1.5 text-xs font-medium text-muted-foreground',
  // 既存の WARNING_NOTE（CollectedFilesReadyRow）と同じ作法: 警告色は枠と文字だけで、面は敷かない
  warning: 'mt-1.5 rounded-lg border border-warning px-3 py-2 text-xs text-warning'
} as const;

const THUMB_CLASS = 'size-10 shrink-0 rounded-sm';

export interface CollectedFileSetRowProps {
  row: ResolvedFilesChoiceRow;
  /** 記事本文の参照がこの束へ繋がるか（注記と、取り込まれないときの警告枠）。無ければ何も出さない */
  articleInfo?: ArticleRowInfo;
  /** images の 1 枚目。無ければ種類のアイコン */
  previewUrl?: string;
  /** 行の下に足す注記（本体の行の「置き換わります」・種類不一致の警告）。row.note とは別 */
  extraNotes?: RowNote[];
  onCheckedChange: (setId: number, checked: boolean) => void;
  onVariantContentTypeChange: (setId: number, contentTypeId: string) => void;
}

function RowIcon({ row, previewUrl }: Pick<CollectedFileSetRowProps, 'row' | 'previewUrl'>) {
  if (row.kind === 'images' && previewUrl) {
    return <SquareThumb src={previewUrl} alt='' className={THUMB_CLASS} />;
  }
  const Icon = COLLECTED_FILE_KIND_ICONS[row.kind];
  return (
    <div
      className={`flex items-center justify-center border border-border bg-muted text-muted-foreground ${THUMB_CLASS}`}
    >
      <Icon size={16} strokeWidth={1.5} aria-hidden='true' />
    </div>
  );
}

function VariantSelect({
  row,
  label,
  onChange
}: {
  row: ResolvedFilesChoiceRow;
  label: string;
  onChange: (setId: number, contentTypeId: string) => void;
}) {
  return (
    <div className='ml-3 flex items-center gap-2 col-span-3 col-start-3 row-start-2 @3xl:col-span-1 @3xl:col-start-4 @3xl:row-start-1'>
      <span className='text-[11px] text-muted-foreground @3xl:hidden'>作品形式</span>
      <Select value={row.variantContentType} onValueChange={(next) => onChange(row.setId, next)}>
        <SelectTrigger size='sm' aria-label={`${label}の作品形式`} className='w-32'>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {row.variantOptions.map((id) => (
            <SelectItem key={id} value={id}>
              {contentTypeStatsLabel(id).label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

export function CollectedFileSetRow({
  row,
  articleInfo,
  previewUrl,
  extraNotes = [],
  onCheckedChange,
  onVariantContentTypeChange
}: CollectedFileSetRowProps) {
  const { label, unit } = COLLECTED_FILE_KIND_LABELS[row.kind];
  const isVariant = row.variantNumber !== null;
  const detail = [
    formatSize(row.totalBytes),
    STATUS_LABELS[row.status],
    isVariant ? `差分 ${row.variantNumber} へ載ります` : null
  ]
    .filter(Boolean)
    .join(' · ');
  // scroll-mt-16: 「<種類>の束へ」（jumpToSet）で寄せたとき、固定したタブ帯（SP 56px / PC 60px）の下に隠れない
  return (
    <li
      id={`collected-file-set-${row.setId}`}
      data-checked={row.checked ? '' : undefined}
      className={`grid scroll-mt-16 grid-cols-[auto_auto_minmax(0,1fr)_auto_auto] items-center rounded-lg border px-3 py-2 data-checked:bg-primary-soft ${articleInfo?.dropped ? 'border-warning' : 'border-border'}`}
    >
      <Checkbox
        checked={row.checked}
        disabled={!row.canBeMain}
        onCheckedChange={(next) => onCheckedChange(row.setId, next === true)}
        aria-label={`${label}を取り込む`}
      />
      <span className='ml-3'>
        <RowIcon row={row} previewUrl={previewUrl} />
      </span>
      <span className='ml-3 flex min-w-0 flex-col col-span-2 @3xl:col-span-1'>
        <span className='truncate text-xs font-semibold'>{`${label} ${row.fileCount} ${unit}`}</span>
        <span className='truncate text-[11px] font-medium tabular-nums text-muted-foreground'>
          {detail}
        </span>
      </span>
      {isVariant && row.showVariantSelect && (
        <VariantSelect row={row} label={label} onChange={onVariantContentTypeChange} />
      )}
      <label className='col-start-5 row-start-1 ml-3 flex items-center gap-1.5 text-[11px] text-muted-foreground'>
        <RadioGroupItem
          value={String(row.setId)}
          disabled={!row.canBeMain || !row.checked}
          aria-label={`${label}を本体にする`}
          // 選ばれた行の面（bg-primary-soft）の上で、既定の枠（border-input）が溶けて見えなくなる
          // （ダーク）。未選択・有効のときだけ枠を muted-foreground にする。選択中・無効は既定のまま
          className='enabled:data-[state=unchecked]:border-muted-foreground'
        />
        本体
      </label>
      {row.note && <p className={`col-span-5 ${NOTE_CLASS.muted}`}>{row.note}</p>}
      {articleInfo?.note && (
        <p
          data-testid='collected-file-set-article-note'
          className={`col-span-5 ${NOTE_CLASS.muted}`}
        >
          {articleInfo.note}
        </p>
      )}
      {extraNotes.map((n) => (
        <p key={n.text} data-testid={n.testId} className={`col-span-5 ${NOTE_CLASS[n.tone]}`}>
          {n.text}
        </p>
      ))}
    </li>
  );
}
