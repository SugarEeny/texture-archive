import { useMemo, useEffect } from 'react';
import type { MasterData } from '../services/api';
import type { FileSlot } from '../utils/fileUtils';
import { filterContentTypesByGroup } from '../utils/contentTypeGroups';
import { slotExtensions, slotHasContent } from '../utils/fileSlotContent';
import { collectedFileKindMatchesContentType } from '../utils/collected/collectedFileKinds';

interface Params {
  masterData: MasterData | null;
  fileSlots: FileSlot[];
  contentTypeId: string;
  setContentTypeId: (id: string) => void;
  /** true のとき、contentTypeId と同じ互換グループ内の types のみ返す（編集ページ用） */
  restrictToGroup?: boolean;
  /**
   * アップロード済み（Content.path が非 null）かどうか。true では厳格グループを使い
   * manga/cg ↔ image を候補から外す（保存レイアウトが確定しており切り替えると壊れるため）。
   */
  uploaded?: boolean;
  /** true のとき、未選択なら default 行より先に「その他ファイル」を選ぶ（主スロットに画像以外入りの zip がある時） */
  preferFiles?: boolean;
}

interface Result {
  compatibleContentTypes: { id: string; name: string }[];
}

/** main スロットの拡張子集合から対応する contentTypeId の Set を算出する */
function resolveCompatibleIds(
  extensions: string[],
  assignments: MasterData['archiveTypeAssignments']
): Set<string> | null {
  const perExtSets = extensions.map((ext) => {
    const accepting = new Set<string>();
    for (const a of assignments) {
      if (a.archiveTypeId === ext || a.archiveTypeId === 'as-is') accepting.add(a.contentTypeId);
    }
    return accepting;
  });
  if (perExtSets.length === 0) return null;
  return perExtSets.reduce((acc, set) => new Set([...acc].filter((id) => set.has(id))));
}

/** スロットが採録の作品ファイル（束）を持つ場合、その kind に対応する作品形式だけへさらに絞り込む */
function restrictByCollectedKind(
  types: { id: string; name: string }[],
  slot: FileSlot
): { id: string; name: string }[] {
  const { collectedFiles } = slot;
  if (!collectedFiles) return types;
  return types.filter((ct) => collectedFileKindMatchesContentType(collectedFiles.kind, ct.id));
}

export function useContentTypeAutoSelect({
  masterData,
  fileSlots,
  contentTypeId,
  setContentTypeId,
  restrictToGroup,
  uploaded,
  preferFiles
}: Params): Result {
  const compatibleContentTypes = useMemo(() => {
    if (!masterData) return [];

    // グループ制限モード（編集ページ用）
    if (restrictToGroup && contentTypeId) {
      return filterContentTypesByGroup(masterData.contentTypes, contentTypeId, uploaded ?? false);
    }

    const mainSlot = fileSlots.find((s) => s.type === 'main');
    if (!mainSlot || !slotHasContent(mainSlot)) return masterData.contentTypes;

    const compatibleIds = resolveCompatibleIds(
      slotExtensions(mainSlot),
      masterData.archiveTypeAssignments
    );
    const compatible = compatibleIds
      ? masterData.contentTypes.filter((ct) => compatibleIds.has(ct.id))
      : masterData.contentTypes;
    return restrictByCollectedKind(compatible, mainSlot);
  }, [masterData, fileSlots, restrictToGroup, uploaded, contentTypeId]);

  useEffect(() => {
    if (!masterData) return;
    const mainSlot = fileSlots.find((s) => s.type === 'main');
    if (!mainSlot || !slotHasContent(mainSlot)) return;

    if (contentTypeId && !compatibleContentTypes.some((ct) => ct.id === contentTypeId)) {
      setContentTypeId('');
      return;
    }
    if (contentTypeId) return;

    // 1 件に絞られた場合は自動選択
    if (compatibleContentTypes.length === 1) {
      setContentTypeId(compatibleContentTypes[0].id);
      return;
    }

    if (preferFiles && compatibleContentTypes.some((ct) => ct.id === 'files')) {
      setContentTypeId('files');
      return;
    }

    // デフォルト assignment から自動選択
    for (const ext of slotExtensions(mainSlot)) {
      const def = masterData.archiveTypeAssignments.find(
        (a) =>
          a.archiveTypeId === ext &&
          a.isDefault &&
          compatibleContentTypes.some((ct) => ct.id === a.contentTypeId)
      );
      if (def) {
        setContentTypeId(def.contentTypeId);
        return;
      }
    }
  }, [compatibleContentTypes, contentTypeId, masterData, fileSlots, setContentTypeId, preferFiles]);

  return { compatibleContentTypes };
}
