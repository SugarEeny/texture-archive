/**
 * 一括反映の**入出力の形**（画面が読む DTO と、画面が送るスイッチ）。
 *
 * **Prisma も他の server モジュールも import しない純粋な型ファイル**（`attachTypes.ts` /
 * `collectedDtoTypes.ts` と同じ規約）。フロントがここを `import type` するので、
 * Prisma の型グラフを引き込まないこと。書き込みの指示（RowWrite）と select は
 * `applyPlanTypes.ts` に置く（あちらはサーバ専用）。`releaseDateLabel.ts` は同じ「純粋な
 * ファイル」規約に沿うので、値の import（NEUTRAL_RELEASE_DATE_LABEL）はここでも許容する。
 */

import { NEUTRAL_RELEASE_DATE_LABEL } from '../releaseDateLabel';

/** 反映する項目。基本情報は1つずつ選べる（画面では親チェックで一括切り替え） */
export interface ApplyFieldSwitches {
  title: boolean;
  publisher: boolean;
  series: boolean;
  volNumber: boolean;
  releaseDate: boolean;
  url: boolean;
  contentType: boolean;
  maturityRating: boolean;
  tags: boolean;
  creators: boolean;
  /** 購入価格と定価 */
  price: boolean;
  description: boolean;
  thumbnail: boolean;
}

export const ALL_FIELDS: ApplyFieldSwitches = {
  title: true,
  publisher: true,
  series: true,
  volNumber: true,
  releaseDate: true,
  url: true,
  contentType: true,
  maturityRating: true,
  tags: true,
  creators: true,
  price: true,
  description: true,
  thumbnail: true
};

export interface ApplyOptions {
  fields: ApplyFieldSwitches;
  /** 既存の値を置き換える。タグ・クレジットには効かない（常に追加のみ） */
  overwrite: boolean;
}

export interface ApplyFilter {
  /** Platform の名前。空なら全部 */
  platform?: string;
  /** 買った事実がまだ作品へ取り込まれていないものだけ */
  unimportedPurchaseOnly?: boolean;
}

/** 画面に出す変更点。値は表示用（タグ・クレジットは件数） */
export interface PlanChange {
  key: keyof ApplyFieldSwitches | 'paid' | 'list';
  value: string;
  /** 作品に既にある値を置き換えるか（上書きモードで現在値があるとき、または仮の値のとき）。false は空欄を埋めるだけ */
  replaces: boolean;
  /**
   * 置き換え前の値の表示用文字列。`replaces` でも表示できる値が無いもの（サムネイル等）や、
   * 件数で見せるタグ・クレジットは省略する
   */
  before?: string;
  /**
   * releaseDate の変更だけ。入る日時（UTC の ISO）。サーバーは端末の TZ を知らないので文字列にせず、
   * 画面が端末の TZ で整形する（`value` は日付のまま）
   */
  releasedAt?: string;
  /** releaseDate の置き換え前の日時（UTC の ISO）。`before` の日付に添えて画面が整形する */
  beforeReleasedAt?: string;
}

/**
 * 変更点の日本語ラベル。画面（`PlanCell` / `PlanPreview`）とサーバ（`runApply` の直近の要約）が
 * 同じ表を読む。このファイルは Prisma にも fetch にも依存しない純粋な型ファイルなので、
 * フロントは値のまま import できる（`src/types/backgroundTasks.ts` と同じ経路）
 */
export const PLAN_CHANGE_LABELS: Record<PlanChange['key'], string> = {
  title: '題名',
  // 購入の持ち主。フォルダからの取り込みで「不明」のままなら、作者（定期購読・SNS を含む）も入る
  publisher: 'サークル / 作者',
  series: 'シリーズ',
  volNumber: '巻数',
  // 複数プラットフォームの採録をまとめて反映する画面なので種別が混ざる → 中立語
  releaseDate: NEUTRAL_RELEASE_DATE_LABEL,
  url: 'URL',
  contentType: '作品形式',
  maturityRating: 'レーティング',
  tags: 'タグ',
  creators: 'クレジット',
  price: '金額',
  paid: '購入価格',
  list: '定価',
  description: '説明文',
  thumbnail: 'サムネイル'
};

export interface RowPlan {
  collectedId: number;
  contentId: number;
  collectedTitle: string;
  contentTitle: string;
  changes: PlanChange[];
  /**
   * 一部だけ入らなかった理由（例: 購入価格が2件あって決められない）。
   * **他の項目が入る行でも出す** —— skipped は「行ごと何も入らない」ときにしか立たないので、
   * これが無いと「触らなかったこと」が画面のどこにも出ない
   */
  notes: string[];
  /** 何も入らない理由。null なら適用対象 */
  skipped: string | null;
}

/** 1 件あたりに出す候補の数。多すぎると人が選べない */
export const CANDIDATES_PER_ROW = 3;

export interface MatchCandidate {
  contentId: number;
  title: string;
  thumbnailUrl: string | null;
  /** 0..1 の類似度（幹の bigram Dice） */
  score: number;
}
