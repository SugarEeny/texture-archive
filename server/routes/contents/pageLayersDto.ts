/**
 * `GET /api/contents/:id/page/:n/layers` 応答の型（型だけ、実装は手順9）。
 *
 * **このファイルは外部 import を持たない。** フロントは `src/types/psdLayers.ts`
 * （手順10で作成予定）から type-only で再 export するだけで済ませたいので、
 * ここに Prisma や express の型を引き込むと境界を越えて漏れる
 * （`server/helpers/masterCsv/dto.ts` / `server/routes/contents/diffGroupsSchema.ts` と同じ取り決め）。
 */

export type PsdLayerNodeKind = 'layer' | 'group';

/**
 * レイヤーの木の1ノード。id は木を上から先行順（pre-order）に辿った番号
 * （`psdLayerModel.ts`、手順7予定）。`layerFlips.ts` の反転ビット位置と対応する
 */
export interface PsdLayerNodeDto {
  id: number;
  /** NFC 正規化済み */
  name: string;
  kind: PsdLayerNodeKind;
  /** 保存時（psd 内）の表示状態（Photoshop の目のアイコン） */
  visible: boolean;
  /** false = 調整レイヤー等、合成に含められない（ピル・目を無効表示にする） */
  renderable: boolean;
  /** true = クリッピングレイヤー（第1階層直下のピル一覧からは除く対象） */
  clipped: boolean;
  /** サムネイルスプライト（`.../layers/thumbs`）内のセル番号（0始まり） */
  thumb: number;
  /** kind: 'group' のときのみ存在（空グループでも `[]`）。'layer' には無い */
  children?: PsdLayerNodeDto[];
}

/** サムネイルスプライトのレイアウト情報 */
export interface PsdPageLayersThumbsInfo {
  /** スプライト内の列数（セル位置 = `(thumb % columns, thumb / columns)` の計算に使う） */
  columns: number;
}

/** `GET .../page/:n/layers` の応答本体 */
export interface PsdPageLayersResponse {
  /** 描画マスタのスタンプ名。thumbs / composite の URL に `v=` として載せてキャッシュを効かせる */
  stamp: string;
  /** 木全体のノード数（グループ・レイヤー合算） */
  nodeCount: number;
  thumbs: PsdPageLayersThumbsInfo;
  /** 上から順（psd 内の描画順そのまま） */
  layers: PsdLayerNodeDto[];
}
