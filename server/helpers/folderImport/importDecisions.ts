import { z } from 'zod';
import { HttpError } from '../HttpError';
import { toMatchKey } from '../matchKey';
import type { Prisma, PrismaClient } from '../prismaClient';
import type {
  FolderImportItemDto,
  FolderImportNewOwner,
  FolderImportRegisterNewInput,
  FolderImportTargetDto
} from './importDtoTypes';
import {
  EDITABLE_WHERE,
  importSearchWhere,
  loadTargetDtos,
  toImportItemDtos,
  UNDECIDED_WHERE
} from './importItemQueries';
import { loadImportTargets } from './loadImportTargets';

const HAS_TARGET_WHERE = {
  OR: [{ targetContentId: { not: null } }, { targetCollectedId: { not: null } }]
} satisfies Prisma.FolderImportItemWhereInput;

/** 新規登録にできる区分。ID が一致したものは採録か作品が既にあるので、二重に作らせない */
export const NEW_KINDS = ['waiting', 'none', 'similar', 'title'] as const;

const MAX_TARGET_RESULTS = 20;

/** 新規登録する作品の持ち主（`FolderImportItem.newOwner` の中身） */
export const newOwnerSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('unknown') }),
  z.object({
    kind: z.enum(['publisher', 'author']),
    id: z.number().int().positive().nullable(),
    name: z.string().trim().min(1).max(200)
  })
]) satisfies z.ZodType<FolderImportNewOwner>;

interface SearchScope {
  q?: string;
  scanId?: number;
}

/** 「すべて選ぶ」。確認が要る理由の付いた件は、1 件ずつ見てもらうので入れない */
export async function selectAllImportItems(
  db: PrismaClient,
  { kind, selected, ...scope }: SearchScope & { kind: 'id' | 'title'; selected: boolean }
): Promise<number> {
  const { count } = await db.folderImportItem.updateMany({
    where: {
      AND: [
        importSearchWhere(scope),
        EDITABLE_WHERE,
        HAS_TARGET_WHERE,
        { matchKind: kind, reviewReason: null, decision: selected ? 'none' : 'target' }
      ]
    },
    data: { decision: selected ? 'target' : 'none', decidedByUser: true }
  });
  return count;
}

export async function decideImportItems(
  db: PrismaClient,
  ids: number[],
  decision: 'target' | 'none' | 'skip'
): Promise<number> {
  const targetable = {
    AND: [HAS_TARGET_WHERE, { matchKind: { notIn: ['blocked', 'registered'] } }]
  };
  const { count } = await db.folderImportItem.updateMany({
    where: {
      AND: [{ id: { in: ids } }, EDITABLE_WHERE, decision === 'target' ? targetable : {}]
    },
    data: { decision, decidedByUser: true }
  });
  return count;
}

async function requireItem(db: PrismaClient, itemId: number) {
  const item = await db.folderImportItem.findUnique({
    where: { id: itemId },
    include: { scan: { select: { contentTypeId: true, platformId: true } } }
  });
  if (!item) throw new HttpError(404, '取り込みの候補が見つかりません');
  return item;
}

/** 採録と同じ外部 ID の作品。あれば、新しく作らずその作品へファイルを付ける */
export async function findContentOfCollected(db: PrismaClient, collectedId: number) {
  const collected = await db.collectedMetadata.findUnique({
    where: { id: collectedId },
    select: { platformId: true, externalId: true }
  });
  if (!collected) throw new HttpError(404, '採録が見つかりません');
  return db.content.findFirst({ where: collected, select: { id: true } });
}

/** ファイルを付けられる作品か。取り込む直前にも同じ検査を通す */
export async function assertAttachableContent(
  db: PrismaClient,
  contentId: number,
  contentTypeId: string
): Promise<void> {
  const content = await db.content.findUnique({
    where: { id: contentId },
    select: {
      contentTypeId: true,
      path: true,
      fileSourceContentId: true,
      deletedAt: true,
      parentContentId: true
    }
  });
  if (!content) throw new HttpError(404, '作品が見つかりません');
  if (content.deletedAt !== null) throw new HttpError(409, 'ゴミ箱に入っている作品です');
  if (content.path !== null || content.fileSourceContentId !== null) {
    throw new HttpError(409, 'この作品には、すでにファイルがあります');
  }
  if (content.parentContentId !== null) throw new HttpError(409, '差分の作品には取り込めません');
  if (content.contentTypeId !== contentTypeId) {
    throw new HttpError(409, '作品形式が、スキャンの設定と違います');
  }
}

/** 選んだ相手の列。採録に対応する作品が既にあれば、その作品へ付ける */
export async function resolveTargetColumns(
  db: PrismaClient,
  ref: { contentId: number | null; collectedId: number | null },
  contentTypeId: string
): Promise<{ targetContentId: number | null; targetCollectedId: number | null }> {
  const linked =
    ref.collectedId === null ? null : await findContentOfCollected(db, ref.collectedId);
  const targetContentId = linked?.id ?? ref.contentId;
  if (targetContentId !== null) await assertAttachableContent(db, targetContentId, contentTypeId);
  return { targetContentId, targetCollectedId: ref.collectedId };
}

/** 候補や検索から選んだ相手に決める */
export async function chooseImportTarget(
  db: PrismaClient,
  itemId: number,
  ref: { contentId: number | null; collectedId: number | null }
): Promise<FolderImportItemDto> {
  const item = await requireItem(db, itemId);
  if (item.matchKind === 'blocked') {
    throw new HttpError(409, item.reviewReason ?? 'この候補は取り込めません');
  }
  const target = await resolveTargetColumns(db, ref, item.scan.contentTypeId);

  const { count } = await db.folderImportItem.updateMany({
    where: { AND: [{ id: itemId }, EDITABLE_WHERE] },
    data: { ...target, decision: 'target', decidedByUser: true }
  });
  if (count === 0) throw new HttpError(409, '取り込み中か、すでに取り込んだ候補です');
  const [dto] = await toImportItemDtos(
    db,
    await db.folderImportItem.findMany({ where: { id: itemId } })
  );
  return dto;
}

/** 相手を手で探す。数万件でも題名と ID だけなので、読み込んでからかなを区別せずに絞る */
export async function searchImportTargets(
  db: PrismaClient,
  itemId: number,
  q: string
): Promise<FolderImportTargetDto[]> {
  const key = toMatchKey(q).trim();
  if (key === '') return [];
  const { scan } = await requireItem(db, itemId);
  const targets = await loadImportTargets(db, scan.platformId);
  const hits = targets
    .filter(
      (target) =>
        target.state === 'open' &&
        (toMatchKey(target.title).includes(key) || toMatchKey(target.externalId ?? '') === key)
    )
    .slice(0, MAX_TARGET_RESULTS)
    .map(({ contentId, collectedId }) => ({ contentId, collectedId }));
  const toDto = await loadTargetDtos(db, hits);
  return hits.map(toDto);
}

/**
 * 採録の無いものを、新規の作品として登録する対象にする（ここではまだ取り込まない）。
 * 画面で見ていた件数と違えば止める。間に照合が変わり、見ていない件まで登録するのを防ぐため。
 */
export async function registerImportItemsAsNew(
  db: PrismaClient,
  { selection, expected, owner, titles }: FolderImportRegisterNewInput
): Promise<number> {
  const chosen: Prisma.FolderImportItemWhereInput =
    'ids' in selection
      ? { id: { in: selection.ids } }
      : { AND: [importSearchWhere(selection), UNDECIDED_WHERE, { matchKind: selection.kind }] };
  const where = {
    AND: [chosen, EDITABLE_WHERE, { matchKind: { in: [...NEW_KINDS] } }]
  } satisfies Prisma.FolderImportItemWhereInput;

  const groups = await db.folderImportItem.groupBy({
    by: ['matchKind'],
    where,
    _count: true
  });
  const actual = new Map(groups.map((group) => [group.matchKind, group._count]));
  if (NEW_KINDS.some((kind) => (actual.get(kind) ?? 0) !== (expected[kind] ?? 0))) {
    throw new HttpError(409, '一覧の内容が変わりました。件数を確かめて、もう一度選んでください');
  }
  if (owner.kind === 'publisher') {
    const others = await db.folderImportItem.count({
      where: { AND: [where, { scan: { route: { not: 'purchase' } } }] }
    });
    if (others > 0) {
      throw new HttpError(
        400,
        `サークルを持ち主にできるのは購入の作品だけです（定期購読・SNS が ${others} 件あります）`
      );
    }
  }

  const [{ count }] = await db.$transaction([
    db.folderImportItem.updateMany({
      where,
      data: { decision: 'new', decidedByUser: true, newOwner: JSON.stringify(owner) }
    }),
    ...titles.map(({ id, title }) =>
      db.folderImportItem.updateMany({
        where: { id, decision: 'new', ...EDITABLE_WHERE },
        data: { newTitle: title }
      })
    )
  ]);
  return count;
}
