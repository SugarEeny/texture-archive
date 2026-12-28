import { z } from 'zod';

/**
 * ブックマークリスト API の**境界を跨ぐ型**（zod スキーマと DTO）。
 *
 * このファイルは `zod` しか import しない。フロントから type-only で再 export して使うため、
 * Express や Prisma を引き込むとフロントの tsc が server の型拡張まで解決しようとして落ちる
 * （server/helpers/playlist/schema.ts と同じ取り決め）。
 */

export interface BookmarkListDto {
  id: number;
  name: string;
  icon: string;
  isShared: boolean;
  /** 閲覧者が持ち主か。共有で読む他人のリストは false */
  isOwner: boolean;
  ownerName: string;
  sortOrder: number;
  itemCount: number;
  createdAt: string;
  updatedAt: string;
}

// icon は playlist と同じく値域を狭めない（未知キーはフロントの getViewIcon が既定へ倒す）
export const createBookmarkListSchema = z
  .object({
    name: z.string().trim().min(1).max(50),
    icon: z.string().min(1).optional(),
    /** 作成と同時に共有する（作ってから PATCH すると途中で失敗した状態が残りうる） */
    isShared: z.boolean().optional()
  })
  .strict();

export const patchBookmarkListSchema = z
  .object({
    name: z.string().trim().min(1).max(50).optional(),
    icon: z.string().min(1).optional(),
    isShared: z.boolean().optional()
  })
  .strict();

/** サイドバーの並べ替え。他人の id が混ざっても弾かず、自分の分だけ反映する */
export const reorderBookmarkListsSchema = z
  .object({ ids: z.array(z.number().int().positive()).max(1000) })
  .strict();

// ── 項目（BookmarkListItem） ────────────────────────────────────

/** 1 リストに入れられる項目数の上限 */
export const MAX_BOOKMARK_LIST_ITEMS = 1000;

/** 項目を入れる時の任意の写し。小説だけが使う（本文の解析はフロントでしかできないため） */
export const addBookmarkListItemSchema = z
  .object({
    excerpt: z.string().max(500).optional(),
    chapterTitle: z.string().max(200).optional()
  })
  .strict();

/**
 * 小説を開いた持ち主が、自分のブックマークの写し（抜粋・章名）を計算し直して送る。
 * 対象は contentId の作品に属する自分のブックマークだけ（他は黙って無視する）。
 */
export const syncBookmarkListExcerptsSchema = z
  .object({
    contentId: z.number().int().positive(),
    items: z
      .array(
        z.object({
          bookmarkId: z.number().int().positive(),
          excerpt: z.string().max(500),
          chapterTitle: z.string().max(200).nullable()
        })
      )
      .max(MAX_BOOKMARK_LIST_ITEMS)
  })
  .strict();

/**
 * 項目の並べ替え。bookmarkIds の順に 0 から振り直す。
 * リストに無い id は無視し、含まれない項目は後ろへ回す。
 */
export const reorderBookmarkListItemsSchema = z
  .object({ bookmarkIds: z.array(z.number().int().positive()).max(MAX_BOOKMARK_LIST_ITEMS) })
  .strict();

/** 作品の状態。deleted = 論理削除済み / hidden = 閲覧者の設定で見えない */
export type BookmarkListItemUnavailable = 'deleted' | 'hidden' | null;

export interface BookmarkListItemDto {
  bookmarkId: number;
  position: number;
  excerpt: string | null;
  chapterTitle: string | null;
  createdAt: string;
  contentId: number;
  fileIndex: number;
  positionStart: number;
  positionEnd: number | null;
  kind: string;
  comment: string | null;
  filePath: string | null;
  fileName: string | null;
  /** ブックマーク本体の updatedAt（サムネ・フレームの版付けに使う） */
  updatedAt: string;
  unavailable: BookmarkListItemUnavailable;
}

/** 音声・動画の項目が指すファイル 1 件ぶん（(contentId, fileIndex) ごとに 1 回） */
export interface BookmarkListFileDto {
  contentId: number;
  fileIndex: number;
  fileName: string | null;
  durationMs: number | null;
  trackTitle: string | null;
  trackArtist: string | null;
  originalName: string | null;
}

/** 詳細レスポンスのうち境界を跨ぐ部分。作品（contents）は作品一覧のカードと同じ形で別に載る */
export interface BookmarkListDetailBase extends BookmarkListDto {
  items: BookmarkListItemDto[];
  files: BookmarkListFileDto[];
  /** 閲覧者の年齢制限で見えず、項目から落とした数（持ち主には常に 0） */
  hiddenCount: number;
}
