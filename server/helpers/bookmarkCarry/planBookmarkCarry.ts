import { isDegenerateImageHash } from '../duplicates/fingerprintQuality';
import type { RebuildLayout } from '../slotRebuild';
import type { BookmarkCarrySnapshot } from './snapshotBookmarkCarry';
import {
  BOOKMARK_CARRY_ITEMS_LIMIT,
  type BookmarkCarryItem,
  type BookmarkCarryReason,
  type BookmarkCarryResult
} from './bookmarkCarryTypes';

export interface CarryBookmark {
  id: number;
  userId: string;
  kind: string;
  fileIndex: number;
  positionStart: number;
  positionEnd: number | null;
  filePath: string | null;
  fileName: string | null;
  comment: string | null;
}

/** 付け替えの単位。page モードは 1 ページ、file モードは 1 ファイル */
export interface CarryUnit {
  filePath: string | null;
  fileName: string | null;
  fileIndex: number;
  /** page モードの 1 始まりのページ番号（file モードは null） */
  page: number | null;
  hash64?: string | null;
  hash256?: string | null;
}

export interface CarryInput {
  mode: 'page' | 'file';
  contentId: number;
  bookmarks: readonly CarryBookmark[];
  oldUnits: readonly CarryUnit[];
  newUnits: readonly CarryUnit[];
  oldFileCount: number;
  newFileCount: number;
  /** keep 経路で残したページの旧キー → 新キー（unitKey で作る） */
  keptMap?: ReadonlyMap<string, string>;
}

type NameReason = 'kept' | 'same_name' | 'single_file';
export interface NamePlan {
  matched: Map<number, { unit: CarryUnit; reason: NameReason }>;
  unmatched: CarryBookmark[];
  unclaimedNewUnits: CarryUnit[];
}

type Anchor = Pick<CarryUnit, 'filePath' | 'fileName'>;

/** 単位の名前キー。page: エントリ名（無ければファイル名）/ file: ファイル名。無ければ null */
export function unitKey(mode: CarryInput['mode'], a: Anchor): string | null {
  if (mode === 'page') {
    if (a.fileName !== null) return `e:${a.fileName}`;
    return a.filePath !== null ? `p:${a.filePath}` : null;
  }
  return a.filePath !== null ? `f:${a.filePath}` : null;
}

const hasAnchor = (b: CarryBookmark) => b.filePath !== null || b.fileName !== null;

/** ブックマークが指す旧単位のキー。file モードで filePath が無ければ fileIndex で旧単位を引く */
export function bookmarkKey(input: CarryInput, b: CarryBookmark): string | null {
  const direct = unitKey(input.mode, b);
  if (direct !== null || input.mode === 'page' || !hasAnchor(b)) return direct;
  const old = input.oldUnits.find((u) => u.fileIndex === b.fileIndex);
  return old ? unitKey('file', old) : null;
}

export function planByName(input: CarryInput): NamePlan {
  const byKey = new Map<string, CarryUnit>();
  for (const u of input.newUnits) {
    const k = unitKey(input.mode, u);
    if (k !== null && !byKey.has(k)) byKey.set(k, u);
  }
  const singleFile = input.mode === 'file' && input.oldFileCount === 1 && input.newFileCount === 1;
  const matched: NamePlan['matched'] = new Map();
  const unmatched: CarryBookmark[] = [];
  const claimed = new Set<CarryUnit>();

  for (const b of input.bookmarks) {
    const key = bookmarkKey(input, b);
    const keptKey = key !== null ? input.keptMap?.get(key) : undefined;
    const kept = keptKey !== undefined ? byKey.get(keptKey) : undefined;
    const same = key !== null ? byKey.get(key) : undefined;
    const lone = singleFile && hasAnchor(b) ? input.newUnits[0] : undefined;
    const hit: [CarryUnit | undefined, NameReason][] = [
      [kept, 'kept'],
      [same, 'same_name'],
      [lone, 'single_file']
    ];
    const found = hit.find(([u]) => u !== undefined);
    if (!found || !found[0]) {
      unmatched.push(b);
      continue;
    }
    matched.set(b.id, { unit: found[0], reason: found[1] });
    claimed.add(found[0]);
  }
  // 残したページ・ファイルは旧の単位そのものなので、ハッシュ照合の相手にしない
  const keptTargets = new Set(input.keptMap?.values() ?? []);
  const free = (u: CarryUnit) => !claimed.has(u) && !keptTargets.has(unitKey(input.mode, u) ?? '');
  return { matched, unmatched, unclaimedNewUnits: input.newUnits.filter(free) };
}

const hasImageHash = (u: CarryUnit): boolean =>
  !!u.hash64 && !!u.hash256 && !isDegenerateImageHash(u.hash64).degenerate;

/** 名前で当たらなかったブックマークの旧単位を引き、ハッシュ照合の結果と削除理由を組む（page モード） */
export function hashMatchesFor(
  input: CarryInput,
  byName: NamePlan,
  pageMatches: ReadonlyMap<string, CarryUnit>,
  /** 旧単位が照合に使えるハッシュを持つか。既定は画像ページ（dHash64 / 256 があり縮退していない） */
  hasHash: (old: CarryUnit) => boolean = hasImageHash
): { hashMatches: Map<number, CarryUnit>; reasons: Map<number, BookmarkCarryReason> } {
  const hashMatches = new Map<number, CarryUnit>();
  const reasons = new Map<number, BookmarkCarryReason>();
  for (const b of byName.unmatched) {
    if (!hasAnchor(b)) continue;
    const key = bookmarkKey(input, b);
    const old =
      key !== null ? input.oldUnits.find((u) => unitKey(input.mode, u) === key) : undefined;
    const hit = key !== null ? pageMatches.get(key) : undefined;
    if (hit) hashMatches.set(b.id, hit);
    else if (!old || !hasHash(old)) reasons.set(b.id, 'no_hash');
    else if (byName.unclaimedNewUnits.length === 0) reasons.set(b.id, 'no_counterpart');
    else reasons.set(b.id, 'hash_unmatched');
  }
  return { hashMatches, reasons };
}

export interface BookmarkUpdate {
  id: number;
  fileIndex: number;
  positionStart: number;
  filePath: string | null;
  fileName: string | null;
}

/** 新しい単位へ移した後のブックマークの位置。file モードは位置・fileName を保つ */
function moved(mode: CarryInput['mode'], b: CarryBookmark, u: CarryUnit): BookmarkUpdate {
  const page = mode === 'page' && u.page !== null;
  return {
    id: b.id,
    fileIndex: u.fileIndex,
    positionStart: page ? (u.page as number) : b.positionStart,
    filePath: u.filePath,
    fileName: mode === 'page' ? u.fileName : b.fileName
  };
}

const changed = (b: CarryBookmark, u: BookmarkUpdate) =>
  b.fileIndex !== u.fileIndex ||
  b.positionStart !== u.positionStart ||
  b.filePath !== u.filePath ||
  b.fileName !== u.fileName;

export function finishPlan(
  input: CarryInput,
  byName: NamePlan,
  hashMatches: ReadonlyMap<number, CarryUnit>,
  selfUserId: string,
  unmatchedReasons: ReadonlyMap<number, BookmarkCarryReason> = new Map()
): { updates: BookmarkUpdate[]; deletes: number[]; result: BookmarkCarryResult } {
  const updates: BookmarkUpdate[] = [];
  const deletes: number[] = [];
  const result: BookmarkCarryResult = {
    carried: { sameName: 0, hash: 0, singleFile: 0 },
    deleted: 0,
    deletedItems: [],
    carriedItems: [],
    others: { carried: 0, deleted: 0 }
  };
  const push = (list: BookmarkCarryItem[], item: BookmarkCarryItem) => {
    if (list.length < BOOKMARK_CARRY_ITEMS_LIMIT) list.push(item);
  };

  for (const b of input.bookmarks) {
    const name = byName.matched.get(b.id);
    const hashUnit = hashMatches.get(b.id);
    const unit = name?.unit ?? hashUnit;
    const mine = b.userId === selfUserId;
    const base = {
      contentId: input.contentId,
      bookmarkId: b.id,
      kind: b.kind,
      fileIndex: b.fileIndex,
      positionStart: b.positionStart,
      positionEnd: b.positionEnd,
      comment: b.comment
    };
    if (!unit) {
      deletes.push(b.id);
      const fallback: BookmarkCarryReason = hasAnchor(b) ? 'no_counterpart' : 'no_anchor';
      const reason = unmatchedReasons.get(b.id) ?? fallback;
      if (mine) {
        result.deleted++;
        push(result.deletedItems, { ...base, outcome: 'delete', reason });
      } else result.others.deleted++;
      continue;
    }
    const upd = moved(input.mode, b, unit);
    // 位置が変わらない行は書き換えない。数は確認モーダルの「残る」と合わせるため数える
    if (changed(b, upd)) updates.push(upd);
    const reason: BookmarkCarryReason = name ? name.reason : 'hash';
    if (!mine) {
      result.others.carried++;
      continue;
    }
    if (reason === 'hash') result.carried.hash++;
    else if (reason === 'single_file') result.carried.singleFile++;
    else result.carried.sameName++;
    push(result.carriedItems, { ...base, outcome: 'match', reason });
  }
  return { updates, deletes, result };
}

/** 退避した旧の状態から旧単位を組む。page = ImageMeta の 1 ページ / file = ContentFile の 1 ファイル */
export function oldUnitsOf(
  snapshot: Pick<BookmarkCarrySnapshot, 'images' | 'files'>,
  mode: CarryInput['mode']
): CarryUnit[] {
  if (mode === 'file') {
    return snapshot.files.map((f) => ({
      filePath: f.fileName,
      fileName: null,
      fileIndex: f.fileIndex,
      page: null
    }));
  }
  return snapshot.images.map((i) => ({
    filePath: i.filePath,
    fileName: i.fileName,
    fileIndex: i.fileIndex,
    page: null,
    hash64: i.pHash64,
    hash256: i.pHash256
  }));
}

/** layout の kept（残したページ）の旧キー → 新キー */
export function keptMapOf(mode: CarryInput['mode'], layout: RebuildLayout): Map<string, string> {
  const map = new Map<string, string>();
  for (const p of layout) {
    if (p.source.kind !== 'kept') continue;
    const from = unitKey(mode, { filePath: p.source.oldFilePath, fileName: p.source.oldFileName });
    const to = unitKey(mode, { filePath: p.newFilePath, fileName: p.newFileName });
    if (from !== null && to !== null && !map.has(from)) map.set(from, to);
  }
  return map;
}
