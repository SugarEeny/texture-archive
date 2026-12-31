import type { FolderImportNewOwner } from '../../types/folderImport';
import { matchesMasterSearch } from '../masterListFilter';

export type OwnerKind = FolderImportNewOwner['kind'];

/** 持ち主の候補（サークルと作者で共通に使う欄だけ） */
export interface OwnerOption {
  id: number;
  name: string;
  nameReading?: string | null;
  aliases: string[];
  usageCount: number;
}

export interface OwnerDraft {
  kind: OwnerKind;
  /** 入力中の名前 */
  name: string;
  /** 一覧から選んだとき */
  pickedId: number | null;
}

export const OWNER_KIND_LABELS: Record<OwnerKind, string> = {
  publisher: 'サークル',
  author: '作者',
  unknown: '不明'
};

export interface ResolvedOwner {
  /** 登録に使える形。まだ決まっていなければ null */
  owner: FolderImportNewOwner | null;
  /** 入力欄の下に出す説明 */
  note: string;
}

/** 入力から持ち主を決める。同じ名前が 1 つだけあれば、それを使う（二重に作らない） */
export function resolveOwner(
  { kind, name, pickedId }: OwnerDraft,
  options: readonly OwnerOption[] | null
): ResolvedOwner {
  if (kind === 'unknown') {
    return { owner: { kind }, note: '持ち主を「不明」で登録します' };
  }
  const label = OWNER_KIND_LABELS[kind];
  const trimmed = name.trim();
  if (trimmed === '') return { owner: null, note: '名前で検索するか、新しい名前を入力します' };
  // 一覧が読めるまでは決めない。既にある名前を、新しく作ると誤って伝えてしまう
  if (options === null) return { owner: null, note: `${label}の一覧を読み込んでいます` };
  const picked = options.find((option) => option.id === pickedId);
  const same = options.filter(
    (option) => option.name === trimmed || option.aliases.includes(trimmed)
  );
  if (picked === undefined && same.length > 1) {
    return { owner: null, note: `同じ名前が ${same.length} 件あります。一覧から選んでください` };
  }
  const found = picked ?? same[0];
  if (found === undefined) {
    return { owner: { kind, id: null, name: trimmed }, note: `「${trimmed}」を新しく作ります` };
  }
  return {
    owner: { kind, id: found.id, name: found.name },
    note: `登録済みの${label} ・ ${found.usageCount.toLocaleString()} 作品`
  };
}

const MAX_SUGGESTIONS = 6;

/** 入力に合う候補。作品の多い順 */
export function suggestOwners(
  options: readonly OwnerOption[],
  { name, pickedId }: OwnerDraft
): OwnerOption[] {
  if (pickedId !== null || name.trim() === '') return [];
  return options
    .filter((option) => matchesMasterSearch(option, name.trim()))
    .sort((a, b) => b.usageCount - a.usageCount)
    .slice(0, MAX_SUGGESTIONS);
}
