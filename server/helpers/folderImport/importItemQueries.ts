import { z } from 'zod';
import type { Prisma, PrismaClient } from '../prismaClient';
import { toMatchKey } from '../matchKey';
import type {
  FolderImportCountsDto,
  FolderImportDecision,
  FolderImportFilterKind,
  FolderImportItemDto,
  FolderImportItemState,
  FolderImportListDto,
  FolderImportSort,
  FolderImportTargetDto,
  ImportMatchKind
} from './importDtoTypes';
import { VARIANT_REASONS } from './arrangeWork';
import { importItemName, loadWorkMembers } from './importWorks';
import { loadWaitingHints } from './waitingHints';

export const IMPORT_FILTER_KINDS = [
  'all',
  'id',
  'title',
  'similar',
  'waiting',
  'none',
  'registered',
  'blocked'
] as const satisfies readonly FolderImportFilterKind[];

export const IMPORT_SORTS = ['path', 'target'] as const satisfies readonly FolderImportSort[];

const PATH_ORDER = [
  { sourcePath: 'asc' },
  { unitKey: 'asc' },
  { id: 'asc' }
] satisfies Prisma.FolderImportItemOrderByWithRelationInput[];

const NULLS_LAST = { sort: 'asc', nulls: 'last' } as const;
/**
 * 相手 → 読めた ID（採録待ち）→ 候補（似ている）の順に、同じものを隣り合わせる。
 * 候補は JSON の文字列のまま比べる。降順なのは、候補の無い `[]` を最後に置くため
 */
const TARGET_ORDER = [
  { targetContentId: NULLS_LAST },
  { targetCollectedId: NULLS_LAST },
  { externalId: NULLS_LAST },
  { candidates: 'desc' },
  ...PATH_ORDER
] satisfies Prisma.FolderImportItemOrderByWithRelationInput[];

const candidatesSchema = z.array(
  z.object({ contentId: z.number().nullable(), collectedId: z.number().nullable() })
);
type TargetRef = z.infer<typeof candidatesSchema>[number];

/** 取り込みの対象になっている件（確認画面で数えるもの） */
export const SELECTED_WHERE = {
  decision: { in: ['target', 'new'] },
  state: { in: ['idle', 'failed'] }
} satisfies Prisma.FolderImportItemWhereInput;

/**
 * 取り込みに入っていない件だけを変える（実行中・取り込み済みは変えない）。
 * 本体にまとめた件は、本体の決定に従うので単独では変えない。
 * 失敗した件でも、作品を作った後のものは変えない。相手を変えると、作りかけの作品が残る（続きは再試行で行う）。
 */
export const EDITABLE_WHERE = {
  AND: [{ leadId: null }, { OR: [{ state: 'idle' }, { state: 'failed', contentId: null }] }]
} satisfies Prisma.FolderImportItemWhereInput;

/** まだ何も決めていない件。区分まるごとの操作は、個別に決めたものを上書きしない */
export const UNDECIDED_WHERE = {
  AND: [EDITABLE_WHERE, { decision: 'none' }]
} satisfies Prisma.FolderImportItemWhereInput;

/** まとめて確定できる、バリアントの案 */
export const VARIANT_PROPOSAL_WHERE = {
  AND: [
    UNDECIDED_WHERE,
    // 人が対象から外したものは、まとめて戻さない
    { decidedByUser: false },
    { reviewReason: { in: [...VARIANT_REASONS] } },
    { OR: [{ targetContentId: { not: null } }, { targetCollectedId: { not: null } }] }
  ]
} satisfies Prisma.FolderImportItemWhereInput;

/**
 * 本体を取り込んだ後に取り残されたバリアント（残りをやめた・失敗した）。
 * 本体が取り込み済みだと一覧からは選べないので、次の取り込みで一緒に入れる
 */
export const LEFTOVER_VARIANT_WHERE = {
  role: 'variant',
  state: { in: ['idle', 'failed'] },
  lead: { state: 'done', content: { deletedAt: null } }
} satisfies Prisma.FolderImportItemWhereInput;

/** 区分の条件。取り込み済みは、元の区分ではなく `registered` に入れる */
export function importKindWhere(kind: FolderImportFilterKind): Prisma.FolderImportItemWhereInput {
  if (kind === 'all') return {};
  if (kind === 'registered') return { OR: [{ matchKind: kind }, { state: 'done' }] };
  return { matchKind: kind, state: { not: 'done' } };
}

/** 一覧と件数の元になる条件。1 作品 = 1 行なので、本体にまとめた件は数えない */
export function importSearchWhere(query: {
  q?: string;
  scanId?: number;
}): Prisma.FolderImportItemWhereInput {
  const key = toMatchKey(query.q ?? '').trim();
  const searchText = { contains: key };
  return {
    leadId: null,
    ...(query.scanId === undefined ? {} : { scanId: query.scanId }),
    ...(key === '' ? {} : { OR: [{ searchText }, { members: { some: { searchText } } }] })
  };
}

export async function countImportItems(
  db: PrismaClient,
  where: Prisma.FolderImportItemWhereInput
): Promise<FolderImportCountsDto> {
  const [groups, done, selected, waiting, none, idProposals, titleProposals] = await Promise.all([
    db.folderImportItem.groupBy({
      by: ['matchKind'],
      where: { AND: [where, { state: { not: 'done' } }] },
      _count: true
    }),
    db.folderImportItem.count({ where: { AND: [where, { state: 'done' }] } }),
    db.folderImportItem.count({ where: { AND: [where, SELECTED_WHERE] } }),
    ...(['waiting', 'none'] as const).map((matchKind) =>
      db.folderImportItem.count({ where: { AND: [where, UNDECIDED_WHERE, { matchKind }] } })
    ),
    ...(['id', 'title'] as const).map((matchKind) =>
      db.folderImportItem.count({ where: { AND: [where, VARIANT_PROPOSAL_WHERE, { matchKind }] } })
    )
  ]);
  const byKind = Object.fromEntries(IMPORT_FILTER_KINDS.map((kind) => [kind, 0])) as Record<
    FolderImportFilterKind,
    number
  >;
  for (const group of groups) byKind[group.matchKind as ImportMatchKind] = group._count;
  byKind.registered += done;
  byKind.all = done + groups.reduce((sum, group) => sum + group._count, 0);
  return {
    byKind,
    selected,
    undecided: { waiting, none },
    proposals: { id: idProposals, title: titleProposals }
  };
}

const payloadNamesSchema = z.object({
  publisher: z.string().optional(),
  primaryCreator: z.string().optional()
});

/** 採録の持ち主の名前。購入はサークルを先に、ほかは代表の作者だけを見る。読めない payload は null */
export function collectedOwnerName(
  payload: string,
  isPurchase: boolean
): { kind: 'publisher' | 'author'; name: string } | null {
  const parsed = payloadNamesSchema.safeParse(JSON.parse(payload));
  if (!parsed.success) return null;
  const { publisher, primaryCreator } = parsed.data;
  if (isPurchase && publisher !== undefined) return { kind: 'publisher', name: publisher };
  return primaryCreator === undefined ? null : { kind: 'author', name: primaryCreator };
}

/** 照合の相手を引く関数を作る。1 ページぶんの id だけを引くので、変数の上限には当たらない */
export async function loadTargetDtos(
  db: PrismaClient,
  refs: readonly TargetRef[]
): Promise<(ref: TargetRef) => FolderImportTargetDto> {
  const idsOf = (key: keyof TargetRef) => [
    ...new Set(refs.map((ref) => ref[key]).filter((id) => id !== null))
  ];
  const author = { select: { author: { select: { name: true } } } };
  const [contents, collected] = await Promise.all([
    db.content.findMany({
      where: { id: { in: idsOf('contentId') } },
      select: {
        id: true,
        title: true,
        externalId: true,
        thumbnailPath: true,
        contentPurchase: {
          select: { publisher: { select: { name: true } }, author: { select: { name: true } } }
        },
        contentSubscription: author,
        contentSocialMedia: author
      }
    }),
    db.collectedMetadata.findMany({
      where: { id: { in: idsOf('collectedId') } },
      select: { id: true, title: true, externalId: true, thumbnailPath: true, payload: true }
    })
  ]);
  const contentById = new Map(contents.map((row) => [row.id, row]));
  const collectedById = new Map(collected.map((row) => [row.id, row]));

  return (ref) => {
    const content = ref.contentId === null ? undefined : contentById.get(ref.contentId);
    if (content) {
      return {
        ...ref,
        title: content.title,
        ownerName:
          content.contentPurchase?.publisher?.name ??
          content.contentPurchase?.author?.name ??
          content.contentSubscription?.author.name ??
          content.contentSocialMedia?.author.name ??
          null,
        externalId: content.externalId,
        thumbnailUrl: content.thumbnailPath ? `/api/media/${content.id}/thumbnail` : null
      };
    }
    const row = ref.collectedId === null ? undefined : collectedById.get(ref.collectedId);
    return {
      ...ref,
      title: row?.title ?? null,
      ownerName: row ? (collectedOwnerName(row.payload, true)?.name ?? null) : null,
      externalId: row?.externalId ?? null,
      thumbnailUrl: row?.thumbnailPath ? `/api/inbox/collected/${row.id}/thumbnail` : null
    };
  };
}

type ItemRow = Prisma.FolderImportItemGetPayload<object>;

function targetRefOf(row: ItemRow): TargetRef | null {
  if (row.targetContentId === null && row.targetCollectedId === null) return null;
  return { contentId: row.targetContentId, collectedId: row.targetCollectedId };
}

export async function toImportItemDtos(
  db: PrismaClient,
  rows: readonly ItemRow[]
): Promise<FolderImportItemDto[]> {
  const refs = rows.map((row) => ({
    target: targetRefOf(row),
    candidates: candidatesSchema.parse(JSON.parse(row.candidates))
  }));
  const [toTarget, waitingHints, workMembers] = await Promise.all([
    loadTargetDtos(
      db,
      refs.flatMap((ref) => (ref.target ? [ref.target, ...ref.candidates] : ref.candidates))
    ),
    loadWaitingHints(db, rows),
    loadWorkMembers(db, rows)
  ]);
  return rows.map((row, i) => ({
    id: row.id,
    scanId: row.scanId,
    sourcePath: row.sourcePath,
    name: importItemName(row),
    fileCount: row.fileCount,
    totalBytes: Number(row.totalBytes),
    parsedTitle: row.parsedTitle,
    externalId: row.externalId,
    matchKind: row.matchKind as ImportMatchKind,
    reviewReason: row.reviewReason,
    waitingHint: waitingHints.get(row.id) ?? null,
    target: refs[i].target ? toTarget(refs[i].target) : null,
    candidates: refs[i].candidates.map(toTarget),
    decision: row.decision as FolderImportDecision,
    decidedByUser: row.decidedByUser,
    newTitle: row.newTitle,
    state: row.state as FolderImportItemState,
    errorMessage: row.errorMessage,
    contentId: row.contentId,
    work: workMembers.get(row.id) ?? []
  }));
}

export async function listImportItems(
  db: PrismaClient,
  query: {
    kind: FolderImportFilterKind;
    q?: string;
    scanId?: number;
    sort: FolderImportSort;
    page: number;
    pageSize: number;
  }
): Promise<FolderImportListDto> {
  const { kind, page, pageSize } = query;
  const base = importSearchWhere(query);
  const [counts, rows] = await Promise.all([
    countImportItems(db, base),
    db.folderImportItem.findMany({
      where: { AND: [base, importKindWhere(kind)] },
      orderBy: query.sort === 'target' ? TARGET_ORDER : PATH_ORDER,
      skip: (page - 1) * pageSize,
      take: pageSize
    })
  ]);
  const items = await toImportItemDtos(db, rows);
  return { ...counts, items, total: counts.byKind[kind], page, pageSize };
}
