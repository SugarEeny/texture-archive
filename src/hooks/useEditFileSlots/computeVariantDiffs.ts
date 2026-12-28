import type { ExistingEditSlot, NewEditVariantSlot } from './types';

/** 差分に出すクリエイター。id が無ければ（未登録の名前）null */
export interface DiffCreatorRef {
  id: number | null;
  name: string;
}

export interface VariantDiff {
  key: string;
  label: string | null;
  isNew: boolean;
  fileAddedCount: number;
  contentTypeChanged: boolean;
  maturityChanged: boolean;
  scoreChanged: boolean;
  thumbnailChanged: boolean;
  /** 今のサムネ（スロットのプレビュー。無ければ null） */
  thumbnailUrl: string | null;
  /** 今の作品形式（無ければ null） */
  contentTypeId: string | null;
  creatorsAdded: DiffCreatorRef[];
  creatorsRemoved: DiffCreatorRef[];
  tagsAdded: string[];
  tagsRemoved: string[];
}

export interface ComputeVariantDiffsInput {
  initialSlots: ExistingEditSlot[];
  existingSlots: ExistingEditSlot[];
  newFilesPerSlot: Record<string, File[]>;
  newVariantSlots: NewEditVariantSlot[];
}

function diffExistingVariant(
  init: ExistingEditSlot,
  curr: ExistingEditSlot,
  fileAddedCount: number
): VariantDiff | null {
  const contentTypeChanged = (curr.contentTypeId ?? '') !== (init.contentTypeId ?? '');
  const maturityChanged = (curr.maturityRatingId ?? '') !== (init.maturityRatingId ?? '');
  const scoreChanged = (curr.score ?? null) !== (init.score ?? null);

  const initCKeys = new Set((init.creators ?? []).map((c) => `${c.name}:${c.roleId}`));
  const currCKeys = new Set((curr.creators ?? []).map((c) => `${c.name}:${c.roleId}`));
  const creatorsAdded = (curr.creators ?? [])
    .filter((c) => !initCKeys.has(`${c.name}:${c.roleId}`))
    .map((c) => ({ id: c.id ?? null, name: c.name }));
  const creatorsRemoved = (init.creators ?? [])
    .filter((c) => !currCKeys.has(`${c.name}:${c.roleId}`))
    .map((c) => ({ id: c.id ?? null, name: c.name }));

  const initTags = new Set((init.tags ?? []).map((t) => t.name));
  const currTags = new Set((curr.tags ?? []).map((t) => t.name));
  const tagsAdded = (curr.tags ?? []).filter((t) => !initTags.has(t.name)).map((t) => t.name);
  const tagsRemoved = (init.tags ?? []).filter((t) => !currTags.has(t.name)).map((t) => t.name);

  // ページ・動画フレームから選んだサムネは保存時にサーバーで作るので thumbnailFile は立たない
  const thumbnailChanged =
    curr.thumbnailFile !== undefined ||
    curr.thumbnailPageRef != null ||
    curr.thumbnailFrameRef != null;

  const hasChanges =
    fileAddedCount > 0 ||
    contentTypeChanged ||
    maturityChanged ||
    scoreChanged ||
    thumbnailChanged ||
    creatorsAdded.length > 0 ||
    creatorsRemoved.length > 0 ||
    tagsAdded.length > 0 ||
    tagsRemoved.length > 0;

  if (!hasChanges) return null;
  return {
    key: curr.id,
    label: curr.label,
    isNew: false,
    fileAddedCount,
    contentTypeChanged,
    maturityChanged,
    scoreChanged,
    thumbnailChanged,
    thumbnailUrl: curr.thumbnailPreview || null,
    contentTypeId: curr.contentTypeId || null,
    creatorsAdded,
    creatorsRemoved,
    tagsAdded,
    tagsRemoved
  };
}

export function computeVariantDiffs({
  initialSlots,
  existingSlots,
  newFilesPerSlot,
  newVariantSlots
}: ComputeVariantDiffsInput): VariantDiff[] {
  const diffs: VariantDiff[] = [];

  for (const curr of existingSlots) {
    if (curr.kind !== 'existing-variant' || curr.markedForDeletion) continue;
    const init = initialSlots.find((s) => s.id === curr.id);
    if (!init) continue;
    const fileAddedCount = newFilesPerSlot[curr.id]?.length ?? 0;
    const d = diffExistingVariant(init, curr, fileAddedCount);
    if (d) diffs.push(d);
  }

  for (const nv of newVariantSlots) {
    if (nv.files.length === 0) continue;
    diffs.push({
      key: nv.id,
      label: nv.label,
      isNew: true,
      fileAddedCount: nv.files.length,
      contentTypeChanged: false,
      maturityChanged: false,
      scoreChanged: false,
      thumbnailChanged: false,
      thumbnailUrl: nv.thumbnailPreview || null,
      contentTypeId: nv.contentTypeId || null,
      creatorsAdded: [],
      creatorsRemoved: [],
      tagsAdded: [],
      tagsRemoved: []
    });
  }

  return diffs;
}
