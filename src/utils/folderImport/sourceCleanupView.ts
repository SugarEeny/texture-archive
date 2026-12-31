import type { TaskSnapshot } from '../../types/backgroundTasks';
import type {
  KeptSourceDto,
  SourceCleanupScanDto,
  SourceCompareMode
} from '../../types/folderImport';
import { formatSize } from '../fileUtils';
import { importPathLabel } from './importScanSettings';

const MAX_NAMED_FOLDERS = 3;

export const SOURCE_COMPARE_OPTIONS: {
  value: Extract<SourceCompareMode, 'full' | 'size'>;
  label: string;
  description: string;
}[] = [
  {
    value: 'full',
    label: '中身を全部比べる',
    description: '元と保存先を最後まで読む。数 TB だと数時間かかる'
  },
  {
    value: 'size',
    label: '大きさだけ比べる',
    description: 'ファイルの数と大きさだけを見る。中身は読まないので速い'
  }
];

export const SIZE_ONLY_RISK =
  '大きさが同じなら、中身が壊れていたり書き換わっていたりしても気づかずに消します';

export interface CleanupTotals {
  folders: number;
  count: number;
  bytes: number;
  /** まだ一度も確かめていない件（前に確かめて消さなかった件を除く） */
  unchecked: number;
}

/** 選んだフォルダの合計 */
export function cleanupTotals(
  scans: readonly SourceCleanupScanDto[],
  selected: ReadonlySet<number>
): CleanupTotals {
  const totals: CleanupTotals = { folders: 0, count: 0, bytes: 0, unchecked: 0 };
  for (const { scanId, count, bytes, keptCount } of scans) {
    if (!selected.has(scanId)) continue;
    totals.folders += 1;
    totals.count += count;
    totals.bytes += bytes;
    totals.unchecked += count - keptCount;
  }
  return totals;
}

const COMPARE_LINES: Record<SourceCompareMode, string> = {
  full: '保存先と中身が全部一致したものだけを消します',
  size: '保存先と数・大きさが一致したものだけを消します。中身を比べるのは「同じ中身」のファイルだけです',
  'size-all': '保存先と数・大きさが一致したものだけを消します。中身は比べません'
};

/** 始める前の確認の文 */
export function confirmLines(
  scans: readonly SourceCleanupScanDto[],
  selected: ReadonlySet<number>,
  compare: SourceCompareMode
): string[] {
  const names = scans
    .filter(({ scanId }) => selected.has(scanId))
    .map(({ rootPath }) => importPathLabel(rootPath));
  const rest = names.length - MAX_NAMED_FOLDERS;
  const folders = `${names.slice(0, MAX_NAMED_FOLDERS).join('、')}${rest > 0 ? ` ほか ${rest} フォルダ` : ''}`;
  const { count, bytes } = cleanupTotals(scans, selected);
  return [
    `${folders} の ${count.toLocaleString()} 件（${formatSize(bytes)}）が対象です`,
    COMPARE_LINES[compare]
  ];
}

/** 消さなかった理由の絞り込み。'' はすべて */
export function keptReasonOptions(
  rows: readonly KeptSourceDto[]
): { value: string; label: string }[] {
  const counts = new Map<string, number>();
  for (const { reason } of rows) counts.set(reason, (counts.get(reason) ?? 0) + 1);
  const reasons = [...counts].sort(([, a], [, b]) => b - a);
  return [
    { value: '', label: `すべて ${rows.length.toLocaleString()}` },
    ...reasons.map(([reason, count]) => ({
      value: reason,
      label: `${reason} ${count.toLocaleString()}`
    }))
  ];
}

/** 理由の書き出し。1 行に 1 件、場所とタブ区切りの理由 */
export function keptSourcesText(rows: readonly KeptSourceDto[]): string {
  return rows.map(({ sourcePath, reason }) => `${sourcePath}\t${reason}\n`).join('');
}

const BADGES: Record<TaskSnapshot['status'], string> = {
  running: '実行中',
  succeeded: '完了',
  canceled: '途中で止めました',
  failed: '途中で停止'
};

/** 終わった（止まった）片付けの見出し */
export function cleanupHeadline({ status, summary, counters }: TaskSnapshot): {
  badge: string;
  title: string;
  /** 消した容量を含む文。1 件も消していなければ null */
  deletedLabel: string | null;
  reason: string | null;
} {
  const deleted = counters.find(({ key }) => key === 'deleted');
  return {
    badge: BADGES[status],
    title: `${(deleted?.count ?? 0).toLocaleString()} 件の元ファイルを消しました`,
    deletedLabel: deleted?.label ?? null,
    reason: status === 'failed' ? summary : null
  };
}
