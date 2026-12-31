import type { FolderImportItemDto, FolderImportWorkMemberDto } from '../../types/folderImport';
import { isTargetedItem } from './importItemView';

type Member = FolderImportWorkMemberDto;

/** 場所の短い名前（末尾のフォルダ名かファイル名）。同じ名前が 2 か所あれば、その上のフォルダも付ける */
export function workPlaces(work: readonly Member[]): Map<number, string> {
  const paths = new Map(work.map((m) => [m.id, m.sourcePath.normalize('NFC')]));
  const tail = (path: string, depth: number) => path.split('/').slice(-depth).join('/');
  return new Map(
    work.map((member) => {
      const path = paths.get(member.id) ?? '';
      const isShared = [...paths.values()].some((p) => p !== path && tail(p, 1) === tail(path, 1));
      return [member.id, tail(path, isShared ? 2 : 1) || member.name];
    })
  );
}

/** 作品の行のキー。本体を入れ替えると item.id は変わるが、これは変わらない */
export const workKeyOf = ({ id, work }: Pick<FolderImportItemDto, 'id' | 'work'>): number =>
  Math.min(id, ...work.map((member) => member.id));

/** 取り込み方がもう決まっているか（相手へ取り込む・新規で登録） */
export const isDecidedWork = ({ decision }: Pick<FolderImportItemDto, 'decision'>): boolean =>
  decision === 'target' || decision === 'new';

const isPart = ({ role }: Member) => role === 'main' || role === 'page';
const isLeftOut = ({ role }: Member) => role === 'same' || role === 'excluded';
const sumFiles = (members: readonly Member[]) =>
  members.reduce((sum, member) => sum + member.fileCount, 0);

/** 「12 ページ」。書庫・PDF・動画はページ数が分からないので「1 ファイル」 */
export function workCountLabel(members: readonly Member[]): string {
  const unit = members.every((member) => member.canBePage) ? 'ページ' : 'ファイル';
  return `${sumFiles(members).toLocaleString()} ${unit}`;
}

/** 「12 枚」。取り込まないものや、元のファイルの数に使う */
export function sheetCountLabel(members: readonly Member[]): string {
  const unit = members.every((member) => member.canBePage) ? '枚' : 'ファイル';
  return `${sumFiles(members).toLocaleString()} ${unit}`;
}

/** 「p0〜p2、p5」。番号で並んでいなければ null */
export function pageRangesLabel({ pageRanges }: Pick<Member, 'pageRanges'>): string | null {
  if (pageRanges === null) return null;
  return pageRanges.map(([from, to]) => (from === to ? `p${from}` : `p${from}〜p${to}`)).join('、');
}

/** 「p3 が見つかりません」の「p3」。番号の飛びのほかの理由なら null */
export function missingPagesOf({ reviewReason }: Pick<FolderImportItemDto, 'reviewReason'>) {
  return /^(.+) が見つかりません$/.exec(reviewReason ?? '')?.[1] ?? null;
}

/** 一覧の行の、元のファイル側の 2 行 */
export function workSummary(item: FolderImportItemDto): {
  title: string;
  detail: string;
  isWarning: boolean;
} {
  const { work } = item;
  const places = workPlaces(work);
  const placeOf = (member: Member) => places.get(member.id) ?? member.name;
  const parts = work.filter(isPart);
  const variants = work.filter((member) => member.role === 'variant');
  const isTargeted = isTargetedItem(item);
  const missing = isTargeted ? null : missingPagesOf(item);

  const suffix =
    missing !== null
      ? ` ・ ${missing} が見つかりません`
      : variants.length > 0
        ? ` ＋ バリアント ${variants.length}`
        : parts.length > 1
          ? `（${parts.length} か所をまとめる）`
          : '';

  const isJoinedOnly = parts.length > 1 && variants.length === 0;
  const isConfirmed = isTargeted && item.decidedByUser;
  const active = [...parts, ...variants].map((member) => {
    const ranges = isJoinedOnly && !isConfirmed ? pageRangesLabel(member) : null;
    return ranges === null ? placeOf(member) : `${placeOf(member)} ${ranges}`;
  });
  const leftOut = work
    .filter(isLeftOut)
    .map((member) =>
      member.role === 'same'
        ? `${placeOf(member)}（同じ中身 ${sheetCountLabel([member])}は除く）`
        : `${placeOf(member)}（取り込まない）`
    );
  return {
    title: `本体 ${workCountLabel(parts)}${suffix}`,
    detail: [...new Set(active), ...(isConfirmed ? ['確定済み'] : leftOut)].join(' ・ '),
    isWarning: missing !== null
  };
}

/** 構成の上に出す 1 文。理由の要らないものは null */
export function workNote(item: FolderImportItemDto): { text: string; isWarning: boolean } | null {
  if (item.decision === 'new') return { text: '新規の作品として登録します', isWarning: false };
  if (isTargetedItem(item)) {
    if (item.decidedByUser) {
      return {
        text: '確定済みです。構成を直したときは、確定し直すと反映されます',
        isWarning: false
      };
    }
    const count = item.work.filter(isPart).length;
    if (count < 2) return null;
    return {
      text: `番号が続くので、${count} か所を 1 作品のページにまとめました`,
      isWarning: false
    };
  }
  return item.reviewReason === null ? null : { text: item.reviewReason, isWarning: true };
}

export function confirmWorkLabel(item: FolderImportItemDto): string {
  if (isDecidedWork(item)) return '確定済み・次へ';
  const missing = missingPagesOf(item);
  return missing === null ? 'この構成で確定して次へ' : `${missing} が無いまま確定して次へ`;
}

/** 「作者A のファイルと中身が同じです」。どれと同じか分からなければ null */
export function sameAsText(
  { sameAsPath }: Pick<Member, 'sameAsPath'>,
  work: readonly Member[],
  places: ReadonlyMap<number, string>
): string | null {
  const twin = work.find((member) => member.sourcePath === sameAsPath);
  return twin === undefined
    ? null
    : `${places.get(twin.id) ?? twin.name} のファイルと中身が同じです`;
}

export function excludedText(
  member: Member,
  work: readonly Member[],
  places: ReadonlyMap<number, string>
): string {
  const reason = sameAsText(member, work, places);
  const place = places.get(member.id) ?? member.name;
  return `取り込まない ${sheetCountLabel([member])}（${place}）${reason === null ? '' : `。${reason}`}`;
}

/** 「98765432_p0〜p11.png」。全部の名前が分からない（多くて途中まで）ときは「001.jpg ほか」 */
export function fileRangeLabel(names: readonly string[], fileCount: number): string {
  const first = names[0]?.normalize('NFC') ?? '';
  const last = names.at(-1)?.normalize('NFC') ?? '';
  if (names.length < 2) return first;
  if (names.length < fileCount) return `${first} ほか`;
  const extension = /\.[^.]+$/.exec(first)?.[0] ?? '';
  const from = last.endsWith(extension) ? first.slice(0, first.length - extension.length) : first;
  let shared = 0;
  while (shared < first.length && first[shared] === last[shared]) shared += 1;
  // 番号の途中で切らないよう、共通の部分は区切りの記号までとする
  const cut = /^.*[_\-\s([]/.exec(first.slice(0, shared))?.[0].length ?? 0;
  return `${from}〜${last.slice(cut)}`;
}
