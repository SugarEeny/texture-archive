import type { LicenseEntry, LicenseIndex } from '@/types/licenses';
import { includesMatch } from '@/utils/kanaMatch';

export type LicenseRow =
  | { kind: 'heading'; key: string; label: string }
  | { kind: 'entry'; key: string; entry: LicenseEntry };

/** 一覧に出す行。見出しも 1 行として持つ（仮想化した 1 本の一覧に流すため） */
export function buildLicenseRows(index: LicenseIndex, query: string): LicenseRow[] {
  const needle = query.trim();
  const section = (
    id: string,
    entries: LicenseEntry[],
    label: (count: number) => string
  ): LicenseRow[] => {
    const hits = entries.filter((e) => includesMatch(e.name, needle));
    if (hits.length === 0) return [];
    return [
      { kind: 'heading', key: id, label: label(hits.length) },
      ...hits.map((entry): LicenseRow => ({
        kind: 'entry',
        key: `${id}/${entry.name}@${entry.version ?? ''}`,
        entry
      }))
    ];
  };
  return [
    ...section('bundled', index.bundled, () => '同梱・別プログラム'),
    ...section('packages', index.packages, (n) => `npm パッケージ（${n.toLocaleString()} 件）`)
  ];
}
