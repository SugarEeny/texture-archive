import path from 'path';
import { missingPages, pagesOverlap, type PageRange } from './pageRanges';

/** 機械がバリアントに分けた案に付ける理由。これだけの案は、まとめて確定できる */
export const VARIANT_REASONS = [
  '番号が重なるため、バリアントに分けました',
  '番号で続いていないものがあるため、バリアントに分けました'
] as const;

/** 同じ作品に当たった 1 件 */
export interface WorkMember {
  key: string;
  /** 入っているフォルダ（単位がフォルダならそのもの） */
  folder: string;
  fileCount: number;
  totalBytes: number;
  /** 番号で並んでいなければ null */
  pageRanges: readonly PageRange[] | null;
  /** ファイル名から読めた、バリアントの名前の案 */
  variantLabel: string | null;
  /** 中身が完全に同じ、ほかの件の key */
  sameAs: string | null;
}

/** main = 本体 / page = 本体の続きのページ / variant = バリアント / same = 同じ中身なので取り込まない */
export type WorkRole = 'main' | 'page' | 'variant' | 'same';

export interface WorkArrangement {
  /** 渡した順 */
  roles: { role: WorkRole; label: string | null }[];
  /** 人の確認が要る理由。そのまま取り込めるなら null */
  reviewReason: string | null;
}

/** ページの多い順。同じなら合計の大きい方（縮小したものより元の画像）、最後は場所の順 */
function compareAsMain(a: WorkMember, b: WorkMember): number {
  return (
    b.fileCount - a.fileCount ||
    b.totalBytes - a.totalBytes ||
    a.folder.localeCompare(b.folder, undefined, { numeric: true }) ||
    a.key.localeCompare(b.key, undefined, { numeric: true })
  );
}

const startOf = (member: WorkMember) => member.pageRanges?.[0]?.[0] ?? 0;

function hasOverlap(members: readonly WorkMember[]): boolean {
  return members.some((a, i) =>
    members
      .slice(i + 1)
      .some((b) => a.pageRanges && b.pageRanges && pagesOverlap(a.pageRanges, b.pageRanges))
  );
}

function missingReason(members: readonly WorkMember[]): string | null {
  const missing = missingPages(members.map((member) => member.pageRanges ?? []));
  if (missing.length === 0) return null;
  const labels = missing.map(([from, to]) => (from === to ? `p${from}` : `p${from}〜p${to}`));
  return `${labels.join('、')} が見つかりません`;
}

/** 本体に番号が続いているものを、順につなぐ */
function findContinuations(main: WorkMember, others: readonly WorkMember[]): Set<WorkMember> {
  const joined = new Set<WorkMember>();
  if (main.pageRanges === null) return joined;
  let end = Math.max(...main.pageRanges.map(([, to]) => to));
  const waiting = others
    .filter((member) => member.pageRanges !== null && member.variantLabel === null)
    .sort((a, b) => startOf(a) - startOf(b) || compareAsMain(a, b));
  for (const member of waiting) {
    if (startOf(member) !== end + 1) continue;
    joined.add(member);
    end = Math.max(...(member.pageRanges ?? []).map(([, to]) => to));
  }
  return joined;
}

/** 本体のパスに無い、いちばん内側のフォルダ名 */
function distinctFolderName(folder: string, mainFolder: string): string | null {
  const known = new Set(mainFolder.split('/'));
  const name = folder
    .split('/')
    .filter((part) => !known.has(part))
    .at(-1);
  return name ? name.normalize('NFC') : null;
}

/** 件の名前。`key` は「場所\0 フォルダの中での鍵」で、件がファイルやフォルダなら鍵は空 */
function nameOfKey(key: string): string {
  const [place, unitKey] = key.split('\0');
  return (unitKey || path.posix.basename(place)).normalize('NFC');
}

function labelVariants(variants: readonly WorkMember[], main: WorkMember): Map<WorkMember, string> {
  const labels = new Map<WorkMember, string>();
  const used = new Set<string>();
  for (const member of variants) {
    const folder = distinctFolderName(member.folder, main.folder);
    const base = member.variantLabel ?? folder ?? nameOfKey(member.key);
    let label = base;
    if (used.has(label) && folder !== null && folder !== base) label = `${base} ${folder}`;
    const withFolder = label;
    for (let n = 2; used.has(label); n += 1) label = `${withFolder} (${n})`;
    used.add(label);
    labels.set(member, label);
  }
  return labels;
}

/**
 * 同じ作品に当たった複数の件を、1 作品のページとバリアントに分ける。
 *
 * **確認なしで取り込んでよいのは、番号が重ならず続いているときだけ**（中身が同じものは除いて考える）。
 * それ以外は案であり、理由を付けて人の確認に回す。
 */
export function arrangeWork(members: readonly WorkMember[]): WorkArrangement {
  const keys = new Set(members.filter((m) => m.sameAs === null).map((m) => m.key));
  const isSame = (member: WorkMember) => member.sameAs !== null && keys.has(member.sameAs);
  const active = members.filter((member) => !isSame(member));

  const isOnlyPages =
    active.every((m) => m.pageRanges !== null && m.variantLabel === null) && !hasOverlap(active);
  if (active.length === 1 || isOnlyPages) {
    const first = [...active].sort((a, b) => startOf(a) - startOf(b))[0];
    return {
      roles: members.map((m) => ({
        role: isSame(m) ? 'same' : m === first ? 'main' : 'page',
        label: null
      })),
      reviewReason: active.length === 1 ? null : missingReason(active)
    };
  }

  const [main, ...others] = [...active].sort(compareAsMain);
  const continuations = findContinuations(main, others);
  const variants = active.filter((m) => m !== main && !continuations.has(m));
  const labels = labelVariants(variants, main);
  return {
    roles: members.map((m) => {
      if (isSame(m)) return { role: 'same', label: null };
      if (m === main) return { role: 'main', label: null };
      if (continuations.has(m)) return { role: 'page', label: null };
      return { role: 'variant', label: labels.get(m) ?? null };
    }),
    reviewReason: VARIANT_REASONS[hasOverlap(active) ? 0 : 1]
  };
}
