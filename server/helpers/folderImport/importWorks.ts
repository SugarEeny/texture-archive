import path from 'path';
import type { Prisma, PrismaClient } from '../prismaClient';
import type {
  FolderImportItemState,
  FolderImportWorkMemberDto,
  FolderImportWorkRole
} from './importDtoTypes';
import { pathOfUnitKey } from './arrangeMatches';
import { parseStoredUnit } from './importItemRows';

type ItemRow = Prisma.FolderImportItemGetPayload<object>;

/** 一覧に出す名前（フォルダ名・ファイル名・ID） */
export function importItemName(row: { sourcePath: string; unitKey: string }): string {
  return (row.unitKey || path.posix.basename(row.sourcePath)).normalize('NFC');
}

const ROLE_ORDER: readonly FolderImportWorkRole[] = ['main', 'page', 'variant', 'same', 'excluded'];

function toMemberDto(row: ItemRow, role: FolderImportWorkRole): FolderImportWorkMemberDto {
  const { canJoin, pageRanges, sameAs } = parseStoredUnit(row.parsed);
  return {
    id: row.id,
    sourcePath: row.sourcePath,
    name: importItemName(row),
    fileCount: row.fileCount,
    totalBytes: Number(row.totalBytes),
    role,
    variantLabel: row.variantLabel,
    canBePage: canJoin || pageRanges !== null,
    pageRanges,
    sameAsPath: sameAs === null ? null : pathOfUnitKey(sameAs),
    state: row.state as FolderImportItemState,
    errorMessage: row.errorMessage
  };
}

/** 本体の件ごとの構成（本体 → 続きのページ → バリアント → 取り込まないもの）。1 か所だけなら入れない */
export async function loadWorkMembers(
  db: PrismaClient,
  leads: readonly ItemRow[]
): Promise<Map<number, FolderImportWorkMemberDto[]>> {
  const members = await db.folderImportItem.findMany({
    where: { leadId: { in: leads.map((lead) => lead.id) } },
    orderBy: [{ sourcePath: 'asc' }, { unitKey: 'asc' }, { id: 'asc' }]
  });
  const works = new Map<number, FolderImportWorkMemberDto[]>();
  for (const lead of leads) {
    const own = members.filter((member) => member.leadId === lead.id);
    if (own.length === 0) continue;
    const dtos = own
      .map((member) => toMemberDto(member, member.role as FolderImportWorkRole))
      .sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role));
    works.set(lead.id, [toMemberDto(lead, 'main'), ...dtos]);
  }
  return works;
}
