import type {
  FolderImportArrangementInput,
  FolderImportWorkMemberDto
} from '../../types/folderImport';
import { sheetCountLabel, workCountLabel } from './workView';

type Member = FolderImportWorkMemberDto;
export type ArrangementRole = FolderImportArrangementInput['members'][number]['role'];

/** 直している途中の 1 件。名前は、バリアント以外の間も覚えておく */
export interface ArrangementRow {
  id: number;
  role: ArrangementRole;
  label: string;
}

/** バリアントの名前の案。ファイル名から読めたもの → 末尾のフォルダ名（ファイルなら拡張子を除く） */
function defaultLabel({ variantLabel, sourcePath, name }: Member): string {
  const last = sourcePath.normalize('NFC').split('/').at(-1) ?? '';
  return variantLabel ?? (last.replace(/\.[a-z][a-z0-9]{1,4}$/i, '') || name);
}

export function initialArrangement(work: readonly Member[]): ArrangementRow[] {
  return work.map((member) => ({
    id: member.id,
    role: member.role === 'same' ? 'excluded' : member.role,
    label: defaultLabel(member)
  }));
}

/** 続きのページにできるか。本体と両方が画像のときだけ */
export function canBePageOf(
  member: Member,
  rows: readonly ArrangementRow[],
  work: readonly Member[]
) {
  const mainId = rows.find((row) => row.role === 'main')?.id;
  return member.canBePage && work.find(({ id }) => id === mainId)?.canBePage === true;
}

/** 前の本体の新しい役割。入れ替わる相手の役割を引き継ぐ */
function roleOfOldMain(next: Member | undefined, row: ArrangementRow): ArrangementRole {
  // 人が外したものを本体にしたときは、前の本体まで黙って外さない
  if (row.role === 'excluded' && next?.role !== 'same') return 'variant';
  return row.role;
}

/**
 * 1 件の役割を変える。本体はいつも 1 つなので、本体を替えると前の本体と入れ替わる。
 * 本体の行そのものは変えられない（代わりの本体を選ばせる）。
 */
export function withRole(
  rows: readonly ArrangementRow[],
  work: readonly Member[],
  id: number,
  role: ArrangementRole
): ArrangementRow[] {
  const target = rows.find((row) => row.id === id);
  if (target === undefined || target.role === 'main') return [...rows];
  const swapped = rows.map((row) => {
    if (row.id === id) return { ...row, role };
    if (role !== 'main' || row.role !== 'main') return row;
    return {
      ...row,
      role: roleOfOldMain(
        work.find((member) => member.id === id),
        target
      )
    };
  });
  return swapped.map((row) => {
    if (row.role !== 'page') return row;
    const member = work.find((m) => m.id === row.id);
    return member && canBePageOf(member, swapped, work) ? row : { ...row, role: 'variant' };
  });
}

export const withLabel = (
  rows: readonly ArrangementRow[],
  id: number,
  label: string
): ArrangementRow[] => rows.map((row) => (row.id === id ? { ...row, label } : row));

/** 確定できない理由。できるなら null */
export function arrangementProblem(rows: readonly ArrangementRow[]): string | null {
  const labels = rows.filter((row) => row.role === 'variant').map((row) => row.label.trim());
  if (labels.includes('')) return 'バリアントの名前を入れてください';
  return new Set(labels).size < labels.length ? '同じ名前のバリアントがあります' : null;
}

export function toArrangementMembers(
  rows: readonly ArrangementRow[]
): FolderImportArrangementInput['members'] {
  return rows.map(({ id, role, label }) =>
    role === 'variant' ? { id, role, label: label.trim() } : { id, role }
  );
}

/** 「本体 12 ページ ＋ バリアント「整理済み」「文字なし」 ・ 取り込まない 12 枚」 */
export function arrangementResult(
  rows: readonly ArrangementRow[],
  work: readonly Member[]
): string {
  const membersOf = (...roles: ArrangementRole[]) => {
    const ids = new Set(rows.filter((row) => roles.includes(row.role)).map((row) => row.id));
    return work.filter((member) => ids.has(member.id));
  };
  const variants = rows
    .filter((row) => row.role === 'variant')
    .map((row) => `「${row.label.trim()}」`);
  const excluded = membersOf('excluded');
  return [
    `本体 ${workCountLabel(membersOf('main', 'page'))}`,
    variants.length > 0 ? ` ＋ バリアント${variants.join('')}` : '',
    excluded.length > 0 ? ` ・ 取り込まない ${sheetCountLabel(excluded)}` : ''
  ].join('');
}
