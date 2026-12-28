import { useMemo } from 'react';
import type { SlotLabelOf } from '../../utils/articleDrafts/insertSources';
import type { ShellTab } from '../../utils/shellTabs';

/**
 * タブ行の名前（スロットのタブの slotId → 画面に出す名前）。
 * 記事の打鍵や未保存の印で tabs が作り直されても、名前が同じなら同じ関数を返す
 * （挿入元の区画・lookup を作り直さない）
 */
export function useSlotLabels(tabs: readonly ShellTab[]): SlotLabelOf {
  const pairs = tabs.flatMap((t) => (t.id.kind === 'slot' ? [[t.id.slotId, t.label]] : []));
  const key = JSON.stringify(pairs);
  return useMemo(() => {
    const map = new Map<string, string>(JSON.parse(key) as [string, string][]);
    return (id: string) => map.get(id);
  }, [key]);
}
