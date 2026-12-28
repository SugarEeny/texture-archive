/**
 * 差分ページのグループ化で使う型。
 *
 * 「家族」= 本体（root content）+ そのバリアント（childVariants、id 昇順）。
 * 家族内の全ページを 1 本の配列 `FamilyPage[]` へ集約し、その添字で候補ペア・
 * グループを表す。
 *
 * ページ順（表示順）は `PageKey` の辞書順 `(memberIndex, fileIndex, entryIndex ?? -1)`
 * がそのまま対応する。manga/cg は fileIndex が 0 固定で entryIndex = ページ番号 - 1、
 * image は fileIndex が昇順でそのままページ順になるため、この並びで揃う。
 */

/** 家族の中でページを一意に指す鍵。ページ番号は持たない（DB と同じ。番号は表示時に content ごとに解決する） */
export interface PageKey {
  contentId: number;
  fileIndex: number;
  entryIndex: number | null;
}

/** 家族（本体 + バリアント）の 1 ページ。ImageMeta 1 行に memberIndex を足したもの */
export interface FamilyPage extends PageKey {
  /** 0 = 本体（root）、1.. = childVariants を id 昇順に並べた添字。グループ番号の順序付けに使う */
  memberIndex: number;
  pHash64: string;
  pHash256: string;
  width: number | null;
  height: number | null;
  filePath: string | null;
  fileName: string | null;
}

/** 前段が出す候補ペア。a < b は FamilyPage[] の添字 */
export interface CandidatePair {
  a: number;
  b: number;
  distance: number;
}

/** グループに属する 1 ページ。保存行（member）と同じ情報に、並び順のための memberIndex を足したもの */
export interface DiffGroupPage extends PageKey {
  memberIndex: number;
  filePath: string | null;
  fileName: string | null;
}

/** 計算・保存・手動修正で共有する 1 グループ。pages は表示順（`comparePageOrder`）で 2 ページ以上 */
export interface DiffGroup {
  groupNo: number;
  pages: DiffGroupPage[];
}
