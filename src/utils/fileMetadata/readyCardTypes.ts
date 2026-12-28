// 「そのまま入る」カードの型。buildReadyCards（本体）と readyCardParts（部品）が共有する。

import type {
  CollectedRef,
  CollectedRefKind
} from '../../../server/helpers/contentArticle/collectedRefs';
import type { MetadataSelection } from './applyMetadataImport';
import type { CurrentFormValues } from './buildInitialSelection';
import type { ExtractedMetadata } from './types';

/**
 * 作品形式 / レーティングの行のうち、そのまま入るカードの判定に要る分だけ。
 * useImportDialogState の TermRow と構造的に互換（余分なフィールドがあっても渡せる）
 */
export interface TermRowInput {
  /** サイト表記（払い出し元の言葉そのまま） */
  sourceTerm: string;
  /** 現在の解決先 id。'' は未選択 = 未解決（このときはカードを出さない） */
  value: string;
  choices: { id: string; name: string }[];
  checked: boolean;
}

/**
 * ReadyCard が実際に使う鍵だけの union。`titleSource`（enum）と `creatorRoles`（string[]）は
 * カードの値になり得ないので除く — 呼び出し側が `boolean` を渡せることを型で保証するため
 */
export type ReadyCardSelectionKey = Exclude<
  keyof MetadataSelection,
  'titleSource' | 'creatorRoles'
>;

export interface ReadyCard {
  key: string;
  label: string;
  value: string;
  /** 置き換わる側の旧値（取り消し線で value の前に出す）。持ち主の行で側が入れ替わるときだけ */
  previous?: string;
  /** 値の下に添える注記と、その色。持ち主の行だけが使う */
  note?: string;
  noteTone?: 'warning';
  checked: boolean;
  /**
   * チェックを反転させたときに state.update へ渡す鍵。タグ・クレジットのように個別配列で
   * 持つものは、その配列全体の on/off を表す扱い（null なら切り替え不可）
   */
  selectionKey: ReadyCardSelectionKey | null;
}

export interface ReadyInput {
  metadata: ExtractedMetadata | null;
  target: 'main' | 'variant';
  selection: MetadataSelection | null;
  current: Pick<
    CurrentFormValues,
    | 'title'
    | 'primaryCreatorName'
    | 'primaryCreatorId'
    | 'primaryOwnerKind'
    | 'seriesName'
    | 'volNumber'
    | 'releaseDate'
    | 'url'
  >;
  /** 必須欄（代表者）の呼び名。購入 = サークルか作者（持ち主の行は種類から導く）、他 = 作者 */
  primaryCreatorLabel: string;
  /** releaseDate カードの呼び名。プラットフォーム種別ごとに決まる（releaseDateLabelOf） */
  releaseDateLabel: string;
  /** 出版社欄を持つページ（購入）でのみ true。primaryCreator / publisher の1行化に使う */
  showPublisher: boolean;
  /** metadata.creators と同じ並びの、いま選ばれている役割（ユーザーの上書きを含む） */
  creatorRoles: string[];
  creatorTypes: { id: string; name: string }[];
  /** 採録由来のときだけ。無ければ / 未解決なら出さない */
  workFormatRow: TermRowInput | null;
  maturityRatingRow: TermRowInput | null;
  /**
   * 記事本文の参照を数える範囲（kind ごとの束の枚数）。採録由来のときだけ渡す。
   * 渡されたら 1 ≦ 位置 ≦ 枚数 の参照だけを数え、束の無い種類は 0 件。省略は全部数える
   */
  articleRefLimits?: Partial<Record<CollectedRefKind, number>>;
  /**
   * 記事本文の採録の参照の列挙（`listCollectedRefs(articleBody)`）。ダイアログは描画のたびに
   * 20 万文字を解析し直さないよう 1 回だけ列挙して渡す。省略すると本文から列挙する
   */
  articleRefs?: readonly CollectedRef[];
}
