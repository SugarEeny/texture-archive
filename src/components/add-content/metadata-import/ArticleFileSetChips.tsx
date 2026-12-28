// 記事プレビューの上部に並べる、記事が参照している種類の束だけの切替チップ。
// 押すと束のチェックを反転するだけ（本体・差分の割り当ては resolveFilesChoice の規則に任せ、作品形式には触れない）。

import { COLLECTED_FILE_KIND_LABELS } from '../../../utils/collected/collectedFileSetView';
import type { ArticleRefRow, ArticleRefTallies } from '../../../utils/collected/articleRefFate';

type ChipRow = ArticleRefRow & { canBeMain: boolean };

interface Props {
  rows: readonly ChipRow[];
  tallies: ArticleRefTallies;
  setChecked: (setId: number, checked: boolean) => void;
}

function stateText(row: ChipRow): string {
  if (row.status === 'receiving') return '受信中';
  if (row.status === 'imported') return '取り込み済み';
  if (!row.checked) return 'OFF';
  return row.isMain ? '本体' : `差分 ${row.variantNumber}`;
}

/** その種類の参照が 1 件でもあるか（範囲外の参照も含む。束があるものだけ並べる） */
function isReferenced(row: ChipRow, tallies: ArticleRefTallies): boolean {
  const kind = row.kind;
  if (kind === 'text') return false;
  return Object.values(tallies[kind]).some((n) => n > 0);
}

export function ArticleFileSetChips({ rows, tallies, setChecked }: Props) {
  const shown = rows.filter((row) => isReferenced(row, tallies));
  if (shown.length === 0) return null;
  return (
    <div role='group' aria-label='記事が参照する束' className='flex flex-wrap gap-1.5'>
      {shown.map((row) => {
        const { label, unit } = COLLECTED_FILE_KIND_LABELS[row.kind];
        const on = row.checked;
        return (
          <button
            key={row.setId}
            type='button'
            aria-pressed={on}
            disabled={!row.canBeMain}
            onClick={() => setChecked(row.setId, !row.checked)}
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium disabled:opacity-50 ${
              on
                ? 'border-transparent bg-primary-soft text-primary'
                : 'border-border text-muted-foreground'
            }`}
          >
            <span>{`${label} ${row.fileCount} ${unit}`}</span>{' '}
            <span className='tabular-nums'>{stateText(row)}</span>
          </button>
        );
      })}
    </div>
  );
}
