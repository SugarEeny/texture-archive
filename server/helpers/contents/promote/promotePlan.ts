/**
 * 本体とバリアントの入れ替え（promote）の差分計算。純関数。
 *
 * 「交換」する単値（旧本体 ⇄ 新本体）と、parentContentId・ラベルの規則だけを決める。
 * id / contentTypeId / path / thumbnailPath / readingDirection / fingerprint* / comicInfoWritten* /
 * articleCollectedId は各作品に残すので出さない。
 * description は記事の参照の張り替え（swapFamilyMainRefs）と一緒に applyPromote が扱うので、ここには含めない。
 * 関連テーブル（購入情報・タグ・クリエイター等）の交換は applyPromote 側。
 */

/** 交換する単値の列（Content の列名と同じ） */
export const SWAPPED_COLUMNS = [
  'title',
  'platformId',
  'externalId',
  'url',
  'releaseDate',
  'releasedAt',
  'maturityRatingId',
  'score',
  'volNumber',
  'seriesId',
  'createdAt',
  'accessedAt',
  // 差分グループの計算状態は本体だけが持つので、本体の移動に付いて動く
  'diffGroupVersion',
  'diffGroupedAt',
  'diffGroupsEditedAt'
] as const;

type SwappedColumn = (typeof SWAPPED_COLUMNS)[number];

export interface PromoteSide {
  id: number;
  label: string | null;
  title: string;
  platformId: number | null;
  externalId: string | null;
  url: string | null;
  releaseDate: Date | null;
  releasedAt: Date | null;
  maturityRatingId: string | null;
  score: number | null;
  volNumber: number | null;
  seriesId: number | null;
  createdAt: Date;
  accessedAt: Date | null;
  diffGroupVersion: number | null;
  diffGroupedAt: Date | null;
  diffGroupsEditedAt: Date | null;
}

type SwappedData = Pick<PromoteSide, SwappedColumn>;

export interface PromotePlan {
  /** 旧本体へ書く値（交換後の単値 + parentContentId + label） */
  oldMainData: SwappedData & { parentContentId: number; label: string };
  /** 新本体へ書く値（交換後の単値 + parentContentId。ラベルは受け取る題名と同じときだけ null） */
  newMainData: SwappedData & { parentContentId: null; label?: null };
  /** 親を新本体へ付け替える兄弟（論理削除を含む） */
  siblingIds: number[];
  newParentId: number;
  /**
   * (platformId, externalId) の @@unique を踏まないよう、書く前に両方の externalId を null にするか。
   * 両方 null なら衝突しないので 1 段で書く
   */
  clearExternalIdFirst: boolean;
}

function pickSwapped(side: PromoteSide): SwappedData {
  return {
    title: side.title,
    platformId: side.platformId,
    externalId: side.externalId,
    url: side.url,
    releaseDate: side.releaseDate,
    releasedAt: side.releasedAt,
    maturityRatingId: side.maturityRatingId,
    score: side.score,
    volNumber: side.volNumber,
    seriesId: side.seriesId,
    createdAt: side.createdAt,
    accessedAt: side.accessedAt,
    diffGroupVersion: side.diffGroupVersion,
    diffGroupedAt: side.diffGroupedAt,
    diffGroupsEditedAt: side.diffGroupsEditedAt
  };
}

export function buildPromotePlan(
  oldMain: PromoteSide,
  newMain: PromoteSide,
  siblingIds: number[]
): PromotePlan {
  // バリアントになる旧本体は、区別のためのラベルが要る。空のときだけ旧題名を使う
  const keptLabel = oldMain.label?.trim() ? oldMain.label : oldMain.title;
  // 本体になる側のラベルが受け取る題名と同じなら空にする。上の規則で入れたラベルを、
  // 入れ替え直したときに消して元（空）へ戻すため。違うラベル（「制作メモ」など）は残す
  const redundantLabel = newMain.label !== null && newMain.label.trim() === oldMain.title.trim();
  return {
    oldMainData: { ...pickSwapped(newMain), parentContentId: newMain.id, label: keptLabel },
    newMainData: {
      ...pickSwapped(oldMain),
      parentContentId: null,
      ...(redundantLabel ? { label: null } : {})
    },
    siblingIds,
    newParentId: newMain.id,
    clearExternalIdFirst: oldMain.externalId !== null || newMain.externalId !== null
  };
}
