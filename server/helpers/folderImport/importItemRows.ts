import path from 'path';
import { z } from 'zod';
import type { Prisma } from '../prismaClient';
import { toMatchKey } from '../matchKey';
import type { Placement } from './arrangeMatches';
import type { ImportUnit, ImportUnitKind } from './groupImportUnits';
import { canJoinAsPages, importFileStem } from './importFileRules';
import type { ImportMatch } from './matchImportUnits';
import { parseImportName, type ResolveKnownId } from './parseImportName';

/** `FolderImportItem.parsed` の中身。ファイルを読み直さずに照合だけをやり直すために持つ */
const storedUnitSchema = z.object({
  parsed: z.object({
    externalId: z.string().nullable(),
    idSource: z.enum(['known', 'pattern']).nullable(),
    ambiguousId: z.boolean(),
    page: z.number().nullable(),
    title: z.string().nullable(),
    titleCandidates: z.array(z.string())
  }),
  blocked: z.string().nullable(),
  hasNestedFiles: z.boolean(),
  // 前の版で走査した行には無い
  variantLabel: z.string().nullable().default(null),
  canJoin: z.boolean().default(false),
  pageRanges: z
    .array(z.tuple([z.number(), z.number()]))
    .nullable()
    .default(null),
  sameAs: z.string().nullable().default(null)
});
export type StoredImportUnit = z.infer<typeof storedUnitSchema>;

export function parseStoredUnit(json: string): StoredImportUnit {
  return storedUnitSchema.parse(JSON.parse(json));
}

/** 走査で決まる列（ファイルの構成と、名前の読み取り） */
export function unitColumns(unit: ImportUnit, sameAs: string | null) {
  const { parsed, blocked, hasNestedFiles, variantLabel, canJoin, pageRanges } = unit;
  const stored = { parsed, blocked, hasNestedFiles, variantLabel, canJoin, pageRanges, sameAs };
  return {
    sourcePath: unit.sourcePath,
    unitKey: unit.unitKey,
    fileCount: unit.files.length,
    totalBytes: BigInt(unit.totalBytes),
    manifestHash: unit.manifestHash,
    ...parsedColumns(unit.sourcePath, unit.unitKey, stored)
  };
}

/** 名前の読み取りの列。照合のやり直しで ID が新しく読めたときにも書き直す */
export function parsedColumns(sourcePath: string, unitKey: string, unit: StoredImportUnit) {
  const { externalId, title } = unit.parsed;
  const words = [sourcePath, unitKey, title ?? '', externalId ?? ''];
  return {
    parsedTitle: title,
    externalId,
    searchText: toMatchKey(words.join('\n')),
    parsed: JSON.stringify(unit)
  };
}

export interface DecidedColumns {
  decision: string;
  decidedByUser: boolean;
}

/** まだ取り込みに入っていない件の列 */
export const UNSTARTED = { state: 'idle', runId: null, errorMessage: null } as const;

/**
 * 照合で決まる列。**最初から対象にするのは、確認の要らない「ID が一致」だけ**。
 * 人が決めたもの（選んだ相手・新規・飛ばす・まとめ方）は、やり直しても変えない。
 *
 * まとめた作品の本体は、ここでは対象にしない。まとめ終える前に取り込みが始まると、
 * 続きのページが欠けるため（`saveWorks` が、まとめるのと同時に対象にする）。
 */
export function matchColumns(match: ImportMatch, placement: Placement, current?: DecidedColumns) {
  const matched = {
    matchKind: match.kind,
    candidates: JSON.stringify(
      match.candidates.map(({ contentId, collectedId }) => ({ contentId, collectedId }))
    )
  };
  if (placement.isKept) {
    if (!placement.isReset) return matched;
    // 人が選んだ相手とまとめ方は残し、確定だけを取り消す
    const { reviewReason } = placement;
    return { ...matched, ...UNSTARTED, reviewReason, decision: 'none', decidedByUser: true };
  }
  const isGrouped = placement.isLead || placement.leadIndex !== null;
  const result = {
    ...matched,
    reviewReason: placement.reviewReason,
    leadId: null,
    role: null,
    variantLabel: null
  };
  if (current?.decidedByUser && !isGrouped && !placement.isReset) return result;
  return {
    ...result,
    // 前と違う構成になるので、前の取り込みの「失敗をやり直す」には入れない
    ...(isGrouped || placement.isReset ? UNSTARTED : {}),
    targetContentId: match.target?.contentId ?? null,
    targetCollectedId: match.target?.collectedId ?? null,
    decision: placement.isAutoTarget && !isGrouped ? 'target' : 'none',
    decidedByUser: placement.isDeclined
  } satisfies Prisma.FolderImportItemUncheckedUpdateInput;
}

/** 保存した件から、照合に要るものを読み戻す。前に ID が読めていなければ、名前を読み直す */
export function restoreUnit(
  row: { sourcePath: string; unitKey: string; parsed: string },
  { unitKind, contentTypeId }: { unitKind: ImportUnitKind; contentTypeId: string },
  resolveKnownId: ResolveKnownId
): StoredImportUnit {
  const stored = parseStoredUnit(row.parsed);
  if (stored.parsed.externalId !== null) return stored;
  const name =
    unitKind === 'folder'
      ? path.posix.basename(row.sourcePath)
      : importFileStem(unitKind === 'file' ? row.sourcePath : row.unitKey);
  // 記号を挟む ID は、採録が届いて初めて ID だと分かる
  const parsed = parseImportName(name, resolveKnownId);
  const canJoin = unitKind === 'id' && canJoinAsPages([row.unitKey], contentTypeId);
  const { page } = parsed;
  return { ...stored, parsed, pageRanges: canJoin && page !== null ? [[page, page]] : null };
}
