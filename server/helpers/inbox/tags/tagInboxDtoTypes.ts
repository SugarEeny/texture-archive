/**
 * タグの取り込み（`/inbox/tags`）の要求と応答の型。採録に出てくるが、マスタに無いタグをさばく画面に使う。
 * **Prisma もサーバーの他のモジュールも値では import しない純粋な型ファイル**（`publisherInboxDtoTypes.ts` と同じ規約）。
 */

/** 1 回に決められるタグの数。画面の「すべて選択」もここで止める */
export const TAG_NAMES_LIMIT = 5000;

/** 新しく登録するタグに付けられる親タグの数 */
export const TAG_PARENTS_LIMIT = 50;

/** `POST /inbox/tags/register` の、選んだ全部のタグに付けるもの */
export interface TagRegisterOptions {
  categoryId: number | null;
  adult: boolean;
  /** 登録済みのタグ */
  parentIds: number[];
  /** 名前の横に出す親。`parentIds` の 1 つ */
  primaryParentId: number | null;
}

/** 未登録のタグ 1 つを分ける先の数 */
export const TAG_SPLIT_TARGETS_LIMIT = 20;

/**
 * `キャラA(制服)` を `キャラA` と `制服` に分ける 1 件。分ける先は合わせて 2 つ以上。
 * 分けた先に別名は付けない。次から自動で分かれる形（括弧が 1 組で、中が「キャラと分けて付ける」
 * カテゴリーのタグ）でなければ 400
 */
export interface TagSplit {
  /** 採録に届いた表記のまま */
  name: string;
  /** 登録済みのタグ */
  tagIds: number[];
  /** `TagSplitRequest.newTags` の名前 */
  newNames: string[];
}

/** 分けるために新しく作るタグ */
export interface TagSplitNewTag {
  name: string;
  categoryId: number | null;
  adult: boolean;
}

/** `POST /inbox/tags/split` */
export interface TagSplitRequest {
  splits: TagSplit[];
  /** 同じ名前は 1 つだけ。どれかの `newNames` で使うものに限る */
  newTags: TagSplitNewTag[];
}

/** 未登録のタグ 1 つ */
export interface TagInboxItem {
  /** 採録に届いた表記のまま */
  name: string;
  /** このタグを持つ採録の数 */
  collectedCount: number;
  /** そのうち、作品として登録済みの数（ゴミ箱は除く） */
  workCount: number;
  platformIds: number[];
  /** 人が「今後は出さない」にした */
  hidden: boolean;
}

/** `GET /inbox/tags`。採録の多い順。「出さない」も返し、絞り込みは画面でする */
export interface TagInboxResponse {
  items: TagInboxItem[];
}

/** 何のタグかを確かめるための採録の例 */
export interface TagSample {
  collectedId: number;
  title: string;
  thumbnailUrl: string | null;
}

/** `POST /inbox/tags/usage`。選んだタグ（複数可）を付ける作品の数と、採録の例 */
export interface TagUsageResponse {
  /** 重なる作品は 1 回だけ数える */
  workCount: number;
  samples: TagSample[];
}

/** `POST /inbox/tags/register`・`/alias`・`/split` */
export interface TagDecisionResponse {
  tagCount: number;
  /** タグが付いた（元から付いていたものも含む）作品の数 */
  workCount: number;
}
