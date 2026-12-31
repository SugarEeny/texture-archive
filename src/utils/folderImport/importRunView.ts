import type {
  FolderImportPreviewDto,
  FolderImportRunDto,
  FolderImportRunFailure,
  ImportMatchKind
} from '../../types/folderImport';

export interface PreviewRow {
  label: string;
  count: number;
  bytes: number;
}

const TARGET_LABELS: Partial<Record<ImportMatchKind, string>> = {
  id: 'ID が一致',
  title: '題名が一致（選んだもの）',
  similar: '似ている（確定したもの）'
};
const ROW_ORDER = [
  ...Object.values(TARGET_LABELS),
  '相手を自分で選んだもの',
  '新規の作品として登録'
] as const;

/** 確認の内訳。決まり方ごとに 1 行へまとめる */
export function previewRows(groups: FolderImportPreviewDto['groups']): PreviewRow[] {
  const rows = new Map<string, PreviewRow>();
  for (const { decision, matchKind, count, bytes } of groups) {
    const label =
      decision === 'new'
        ? '新規の作品として登録'
        : (TARGET_LABELS[matchKind] ?? '相手を自分で選んだもの');
    const row = rows.get(label) ?? { label, count: 0, bytes: 0 };
    rows.set(label, { label, count: row.count + count, bytes: row.bytes + bytes });
  }
  return ROW_ORDER.flatMap((label) => rows.get(label) ?? []);
}

/** 終わった（止まった）取り込みの見出し */
export function runHeadline({ status, done, remaining, errorMessage }: FolderImportRunDto): {
  badge: string;
  title: string;
  reason: string | null;
} {
  const count = done.toLocaleString();
  if (remaining === 0) {
    return { badge: '完了', title: `${count} 件を取り込みました`, reason: null };
  }
  const title = `${count} 件まで取り込みました（残り ${remaining.toLocaleString()} 件）`;
  if (status === 'canceled') return { badge: '中止', title, reason: null };
  return {
    badge: '途中で停止',
    title,
    reason: errorMessage ?? 'サーバーが再起動したため、途中で止まりました'
  };
}

/** 失敗の理由の書き出し。1 行に 1 件、場所とタブ区切りの理由 */
export function runFailuresText(rows: readonly FolderImportRunFailure[]): string {
  return rows.map(({ sourcePath, message }) => `${sourcePath}\t${message}\n`).join('');
}
