import { useCallback, useMemo, useState } from 'react';
import type { FolderImportItemDto, FolderImportTargetDto } from '../../types/folderImport';
import { importTargetChoices, importTargetKey } from '../../utils/folderImport/importItemView';

const NONE: FolderImportTargetDto[] = [];

/**
 * 責務: いま見ている 1 件の「候補」と、確定する前に選んでいる相手を持つ
 * 利用元: useMatchDecisions
 * 依存: なし
 * 注意: 別の件へ移ると、選びかけと検索で足した候補は捨てる。最初は決めた相手か、いちばん近い候補を選んでおく。
 */
export function useTargetChoice(item: FolderImportItemDto | null) {
  const [draft, setDraft] = useState<{
    itemId: number;
    found: FolderImportTargetDto[];
    key: string | null;
  } | null>(null);
  const itemId = item?.id ?? null;
  const current = draft !== null && draft.itemId === itemId ? draft : null;
  const found = current?.found ?? NONE;

  const choices = useMemo(
    () => (item === null ? NONE : importTargetChoices(item, found)),
    [item, found]
  );
  const chosen =
    choices.find((choice) => importTargetKey(choice) === current?.key) ?? choices[0] ?? null;

  const choose = useCallback(
    (key: string) => {
      if (itemId !== null) setDraft({ itemId, found, key });
    },
    [itemId, found]
  );
  const addFound = useCallback(
    (target: FolderImportTargetDto) => {
      if (itemId === null) return;
      setDraft({ itemId, found: [...found, target], key: importTargetKey(target) });
    },
    [itemId, found]
  );
  return { choices, chosen, choose, addFound };
}
