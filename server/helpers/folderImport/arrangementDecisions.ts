import { HttpError } from '../HttpError';
import type { Prisma, PrismaClient } from '../prismaClient';
import { resolveTargetColumns } from './importDecisions';
import type { FolderImportArrangementInput, FolderImportItemDto } from './importDtoTypes';
import { parseStoredUnit, UNSTARTED } from './importItemRows';
import { importSearchWhere, toImportItemDtos, VARIANT_PROPOSAL_WHERE } from './importItemQueries';

const isEditable = (row: { state: string; contentId: number | null }) =>
  row.state === 'idle' || (row.state === 'failed' && row.contentId === null);

/** 続きのページにできるのは画像だけ。書庫や PDF をつなぐと、取り込みの最後で失敗する */
function assertJoinable(
  rows: readonly { id: number; parsed: string }[],
  inputs: ReadonlyMap<number, { role: string }>
): void {
  const roleOf = (id: number) => inputs.get(id)?.role;
  if (!rows.some((row) => roleOf(row.id) === 'page')) return;
  const isJoinable = rows
    .filter((row) => ['main', 'page'].includes(roleOf(row.id) ?? ''))
    .every((row) => {
      const { canJoin, pageRanges } = parseStoredUnit(row.parsed);
      return canJoin || pageRanges !== null;
    });
  if (!isJoinable) throw new HttpError(400, '続きのページにできるのは、画像のファイルだけです');
}

/**
 * 人が決めた構成（本体・続きのページ・バリアント・取り込まない）を保存し、取り込みの対象にする。
 * 見ていた間に件が増減していれば止める（見ていないファイルの扱いを決めさせないため）。
 */
export async function saveArrangement(
  db: PrismaClient,
  leadId: number,
  { members, target }: FolderImportArrangementInput
): Promise<FolderImportItemDto> {
  const { scan } = await findLead(db, leadId);
  const chosen = target ? await resolveTargetColumns(db, target, scan.contentTypeId) : null;
  // 確かめてから書くまでの間に取り込みが始まらないよう、1 つのトランザクションで行う
  const mainId = await db.$transaction((tx) => writeArrangement(tx, leadId, members, chosen));
  const [dto] = await toImportItemDtos(
    db,
    await db.folderImportItem.findMany({ where: { id: mainId } })
  );
  return dto;
}

async function findLead(db: Prisma.TransactionClient, id: number) {
  const lead = await db.folderImportItem.findFirst({
    where: { id, leadId: null },
    include: { scan: { select: { contentTypeId: true } } }
  });
  if (!lead) throw new HttpError(404, '取り込みの候補が見つかりません');
  return lead;
}

async function writeArrangement(
  tx: Prisma.TransactionClient,
  leadId: number,
  members: FolderImportArrangementInput['members'],
  chosen: Awaited<ReturnType<typeof resolveTargetColumns>> | null
): Promise<number> {
  const lead = await findLead(tx, leadId);
  const rows = [lead, ...(await tx.folderImportItem.findMany({ where: { leadId } }))];
  const inputs = new Map(members.map((member) => [member.id, member]));
  if (inputs.size !== rows.length || rows.some((row) => !inputs.has(row.id))) {
    throw new HttpError(409, 'この作品のファイルの構成が変わりました。読み直してください');
  }
  const isRegistered = lead.matchKind === 'registered' || lead.matchKind === 'blocked';
  if (isRegistered || !rows.every(isEditable)) {
    throw new HttpError(409, '取り込み中か、すでに取り込んだ作品です');
  }
  // 「新規で登録」にした作品は、相手を選び直さない限り新規のまま
  const isNew = chosen === null && lead.decision === 'new';
  const targetColumns = chosen ?? {
    targetContentId: lead.targetContentId,
    targetCollectedId: lead.targetCollectedId
  };
  const hasTarget =
    targetColumns.targetContentId !== null || targetColumns.targetCollectedId !== null;
  if (!isNew && !hasTarget) {
    throw new HttpError(409, '取り込む相手が決まっていません');
  }
  const main = members.find((member) => member.role === 'main');
  if (!main) throw new HttpError(400, '本体を 1 つ選んでください');

  assertJoinable(rows, inputs);

  const { candidates, reviewReason, newTitle, newOwner } = lead;
  await tx.folderImportItem.update({
    where: { id: main.id },
    data: {
      ...{ ...targetColumns, candidates, reviewReason, newTitle, newOwner },
      ...UNSTARTED,
      leadId: null,
      role: null,
      variantLabel: null,
      decision: isNew ? 'new' : 'target',
      decidedByUser: true
    }
  });
  for (const row of rows) {
    const input = inputs.get(row.id);
    if (!input || row.id === main.id) continue;
    const isStillSame = input.role === 'excluded' && row.role === 'same';
    await tx.folderImportItem.update({
      where: { id: row.id },
      data: {
        ...UNSTARTED,
        leadId: main.id,
        role: isStillSame ? 'same' : input.role,
        variantLabel: input.role === 'variant' ? input.label : null,
        reviewReason: null,
        decision: 'none',
        decidedByUser: false
      }
    });
  }
  return main.id;
}

/** 機械が作ったバリアントの案を、まとめて確定する。ほかの理由で確認が要る件は入れない */
export async function confirmVariantProposals(
  db: PrismaClient,
  {
    kind,
    expected,
    ...scope
  }: { kind: 'id' | 'title'; expected: number; q?: string; scanId?: number }
): Promise<number> {
  const where = { AND: [importSearchWhere(scope), VARIANT_PROPOSAL_WHERE, { matchKind: kind }] };
  if ((await db.folderImportItem.count({ where })) !== expected) {
    throw new HttpError(409, '一覧の内容が変わりました。件数を確かめて、もう一度選んでください');
  }
  const { count } = await db.folderImportItem.updateMany({
    where,
    data: { decision: 'target', decidedByUser: true }
  });
  return count;
}
