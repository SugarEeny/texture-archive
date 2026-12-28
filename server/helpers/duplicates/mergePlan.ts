/**
 * 「片方を完全に削除して 1 件にまとめる」操作の差分計算。純粋関数。
 *
 * 消える側にしか無い情報を黙って捨てないために、項目ごとにどちらを採るかを
 * 画面で選ばせる。ここはその材料を作る側。
 */

import type { resolvePlatformType } from '../contentMapper/shared';
import { releaseDateLabelOf } from '../releaseDateLabel';

export interface MergeCandidate {
  id: number;
  title: string;
  score: number | null;
  label: string | null;
  externalId: string | null;
  url: string | null;
  /** 紹介文。長文なので画面は折りたたんで見せる */
  description: string | null;
  releaseDate: Date | null;
  /** 世に出た瞬間。releaseDate と 1 つの項目として比べ、一緒に採る */
  releasedAt: Date | null;
  volNumber: number | null;
  seriesId: number | null;
  maturityRatingId: string | null;
  /** releaseDate の呼び名を決めるための種別（resolvePlatformType の返り値をそのまま再利用） */
  platformType: ReturnType<typeof resolvePlatformType>;
  tagIds: number[];
  /** `${creatorId}:${creatorTypeId}` の形。役割ごとに別の紐付けなので複合キーにする */
  creatorKeys: string[];
}

/** 単値の項目。key は resolveMergeUpdate の adopt と対応する */
const SCALAR_FIELDS = [
  { key: 'title', label: 'タイトル' },
  { key: 'score', label: '評価' },
  { key: 'label', label: 'ラベル' },
  { key: 'externalId', label: '作品ID' },
  { key: 'url', label: '商品ページ' },
  { key: 'description', label: '紹介文' },
  // ここでの label は使わない。buildMergeDiff が keep.platformType から releaseDateLabelOf で
  // 上書きする（残す側の作品の呼び名に揃える。購入=発売日 / 定期購読=公開日 / SNS=投稿日）
  { key: 'releaseDate', label: '発売日' },
  { key: 'volNumber', label: '巻数' },
  { key: 'seriesId', label: 'シリーズ' },
  { key: 'maturityRatingId', label: 'レーティング' }
] as const;

type ScalarKey = (typeof SCALAR_FIELDS)[number]['key'];
/** 書き込む列。releasedAt は項目に出さず releaseDate と一緒に書く */
type ScalarColumn = ScalarKey | 'releasedAt';

export interface MergeDiffField {
  key: string;
  label: string;
  /** 表示用に文字列化した値。null は「未設定」 */
  keepValue: string | null;
  dropValue: string | null;
  /** 同じなら画面で折りたたむ */
  same: boolean;
}

const show = (v: unknown): string | null => {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) return v.toISOString();
  return String(v);
};

/**
 * 項目の表示値。日付と時刻は 1 つの項目にまとめ、日付だけなら `YYYY-MM-DD`（暦の日付）、
 * 時刻があれば瞬間の ISO。サーバはプロセスの TZ を読めないので、時刻の整形は画面がする
 */
function valueOf(c: MergeCandidate, key: ScalarKey): string | null {
  if (key !== 'releaseDate') return show(c[key]);
  if (c.releasedAt) return c.releasedAt.toISOString();
  return c.releaseDate ? c.releaseDate.toISOString().slice(0, 10) : null;
}

const sameSet = (a: readonly (string | number)[], b: readonly (string | number)[]): boolean => {
  if (a.length !== b.length) return false;
  const setB = new Set(b);
  return a.every((x) => setB.has(x));
};

/** 両者の違いを項目ごとに並べる。同じ項目も返す（画面側で折りたたむ） */
export function buildMergeDiff(keep: MergeCandidate, drop: MergeCandidate): MergeDiffField[] {
  const fields: MergeDiffField[] = SCALAR_FIELDS.map(({ key, label }) => {
    const k = valueOf(keep, key);
    const d = valueOf(drop, key);
    return {
      key,
      label: key === 'releaseDate' ? releaseDateLabelOf(keep.platformType) : label,
      keepValue: k,
      dropValue: d,
      same: k === d
    };
  });

  fields.push({
    key: 'tags',
    label: 'タグ',
    keepValue: keep.tagIds.length === 0 ? null : `${keep.tagIds.length} 件`,
    dropValue: drop.tagIds.length === 0 ? null : `${drop.tagIds.length} 件`,
    same: sameSet(keep.tagIds, drop.tagIds)
  });
  fields.push({
    key: 'creators',
    label: 'クリエイター',
    keepValue: keep.creatorKeys.length === 0 ? null : `${keep.creatorKeys.length} 件`,
    dropValue: drop.creatorKeys.length === 0 ? null : `${drop.creatorKeys.length} 件`,
    same: sameSet(keep.creatorKeys, drop.creatorKeys)
  });
  return fields;
}

export type ScalarChoice = 'keep' | 'drop';
export type SetChoice = 'keep' | 'drop' | 'union';
export type MergeAdoption = Record<string, ScalarChoice | SetChoice>;

export interface MergeUpdate {
  /** 残す側に書き込む値。空なら変更なし。Prisma の update data にそのまま渡せる形にする */
  scalars: Partial<Pick<MergeCandidate, ScalarColumn>>;
  /** 指定があったときだけ入る。undefined は「今のまま」 */
  tagIds?: number[];
  creatorKeys?: string[];
}

/**
 * 採用の指定から、残す側に書き込む値を組み立てる。
 *
 * 既定（指定なし）は「残す側の値を保つ」。値が同じ項目に drop を指定されても
 * 変更は出さない（無駄な更新でタイムスタンプだけ動くのを避ける）。
 * 知らないキーは無視する。古い画面から来た指定で落とさないため。
 */
export function resolveMergeUpdate(
  keep: MergeCandidate,
  drop: MergeCandidate,
  adopt: MergeAdoption
): MergeUpdate {
  const scalars: Partial<Pick<MergeCandidate, ScalarColumn>> = {};
  for (const { key } of SCALAR_FIELDS) {
    if (adopt[key] !== 'drop') continue;
    if (valueOf(keep, key) === valueOf(drop, key)) continue;
    // key ごとに型が違うため、ここだけは代入の型を緩める（値は drop 由来で妥当）
    (scalars as Record<string, unknown>)[key] = drop[key];
    // 日付を採ったら時刻も同じ側から採る（別の作品の時刻を残さない）
    if (key === 'releaseDate') scalars.releasedAt = drop.releasedAt;
  }

  const out: MergeUpdate = { scalars };
  const tags = adopt.tags;
  if (tags === 'drop') out.tagIds = [...drop.tagIds];
  else if (tags === 'union') out.tagIds = [...new Set([...keep.tagIds, ...drop.tagIds])];

  const creators = adopt.creators;
  if (creators === 'drop') out.creatorKeys = [...drop.creatorKeys];
  else if (creators === 'union')
    out.creatorKeys = [...new Set([...keep.creatorKeys, ...drop.creatorKeys])];

  return out;
}
