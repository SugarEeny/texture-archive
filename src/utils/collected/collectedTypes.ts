// 採録（ブラウザ拡張）由来の取り込みで、metadata（値）とは別にダイアログと副作用が要る文脈。
// 値の中間表現は fileMetadata/types.ts の ExtractedMetadata（採録レーン）を使う。

// 型は境界の中立側（サーバの純粋な型ファイル）から取る。API クライアント経由にすると
// fetch 依存の型まで引き込み、同じ純関数をサーバから再利用できなくなる
import type {
  CollectedLinkedContent,
  CollectedPurchase
} from '../../../server/helpers/inbox/collectedDtoTypes';
import type { CollectedFileKind } from '../../../server/helpers/inbox/files/collectedFilesSchema';
import type { TermAliasChange } from './buildTermAliasChanges';

/** 取り込みダイアログが採録由来のときだけ受け取る文脈。フッターの案内と保存後の副作用の判断材料 */
export interface CollectedDialogContext {
  collectedId: number;
  platformId: number;
  /** attach は Platform の名前で受ける */
  platformName: string;
  externalId: string;
  /** 同じ鍵を既に持つ作品。ゴミ箱の作品も鍵を握っているので deletedAt 付き */
  linkedContent: CollectedLinkedContent | null;
  /**
   * 買った事実（採録と同じ行に入っている）。買っていない / 既に取り込み済みなら null。
   * 金額を返すのは `/resolved` だけ（money:read。採録の一覧・単品には金額の列が無い）
   */
  purchase: CollectedPurchase | null;
  /** 作品に紹介文（Content.description）が既にあるか。あれば説明文の既定を OFF にし、副作用でも作らない */
  hasDescription: boolean;
  /**
   * priceType='list' の PriceRecord が既にあるか。hasDescription と同じ扱いで、
   * あれば定価の既定を OFF にし、保存後の副作用でも作らない（追加ページでは常に false）
   */
  hasListPrice: boolean;
  /**
   * priceType='paid' の PriceRecord が既にあるか。編集ページには価格欄が無く、購入を
   * 取り込むと保存後の副作用が paid を作るので、既にあるなら取り込みを既定 OFF にする
   */
  hasPaidPrice: boolean;
  /**
   * 編集ページが渡す作品の現在の鍵。採録の鍵と違えば「取り込むと置き換わる」警告を出す。
   * 追加ページ / 作品に鍵が無いときは null
   */
  existingKey: { platformId: number; externalId: string } | null;
  /**
   * 添えられた作品ファイル（束）の一覧（kind ごとに高々 1 つ）。**追加ページのときだけ**入る
   * （編集ページのダイアログでは作品ファイルを扱わないユーザー合意）。追加ページで束が無ければ
   * 空配列 — undefined は「束を扱わないページ」を意味し、記事本文の参照を範囲で絞らずに数える
   */
  fileSets?: CollectedDialogFileSet[];
}

/** 「選んだ対応を覚える」の 1 行。from は対応表の現在値（null = 新規） */
export interface RoleAliasChange {
  /** trim + NFC 済みの原表記（大小は畳まない） */
  sourceRole: string;
  from: string | null;
  to: string;
}

/** ダイアログ確定時に metadata パッチと一緒に返る、採録だけの意思 */
export interface CollectedImportExtras {
  /** 選んだ役割の対応を対応表に覚える（既定 ON） */
  rememberAliases: boolean;
  /**
   * 取り込む作品ファイル（束）の計画（本体 + 差分）。何も取り込まなければ無い
   */
  importPlan?: FilesImportPlan;
  /**
   * 記事本文を本体にして取り込む（束はすべて差分）。確定時に作品形式を「記事」へそろえ、
   * 本文を本体の下書きへ入れる。importPlan.main は null
   */
  articleAsMain?: boolean;
  /** サムネイルに何を選んだか。'files' のときだけ作品ファイルの1枚目に差し替える。省略は拡張側の既定 */
  thumbnailSource?: 'extension' | 'files';
}

/**
 * ダイアログの onConfirm へ渡る形。extras に、確定時の役割から計算した「覚える差分」を同梱する。
 * 差分は行ごとの最終的な役割から出すので、ダイアログの外（配線フック）ではパッチから復元できない
 */
export interface CollectedImportConfirmation extends CollectedImportExtras {
  aliasChanges: RoleAliasChange[];
  /** 作品形式・レーティングで選んだ対応の覚える差分（役割とは別種目だが、覚えるチェックは共通） */
  termAliasChanges: TermAliasChange[];
}

/**
 * `FileSlot.collectedFiles` の中身。採録に添えられた作品ファイル（束）を、手元の File を
 * 経由せずスロットへ乗せるための最小限の値。**全フィールドが JSON にできる値**
 * （File / Blob を含まない）— アップロードキューの永続化（`uploadQueuePersistence.ts`）が
 * そのまま localStorage へ書けるようにするため。
 *
 * プレビュー用の URL は持たない。`collectedFileUrl(collectedId, 0)`（`collectedRoutes.ts`）で
 * その場で導く（束が入れ替わっても古い URL を持ち越さないように）。
 */
export interface CollectedSlotFiles {
  collectedId: number;
  setId: number;
  kind: CollectedFileKind;
  fileCount: number;
  totalBytes: number;
  /** 拡張子（小文字・先頭のドット無し）の一覧。作品形式の自動選択に使う */
  exts: string[];
  /**
   * images の束の「`<img>` で出せる先頭の位置」（0 始まり）。出せる画像が無ければ null（psd / clip だけ）。
   * 無い（images 以外・永続化された古い値）は 0 とみなす
   */
  previewIndex?: number | null;
  /** previewIndex が null のとき枠に出す形式ラベル（「PSD」「CLIP」） */
  formatLabel?: string | null;
  /** attach と同じく Platform の名前（表示用） */
  platformName: string;
  externalId: string;
}

/** 取り込みダイアログの「作品ファイル」行の元になる束 1 つ（kind ごとに高々 1 つ） */
export interface CollectedDialogFileSet {
  collectedId: number;
  setId: number;
  kind: CollectedFileKind;
  fileCount: number;
  totalBytes: number;
  /** ready = 完了・未取り込み / receiving = 受信途中 / imported = 取り込み済み */
  status: 'ready' | 'receiving' | 'imported';
  /**
   * 束のファイル名（保存名・位置順）。詳細（`GET /files`）から組んだ束だけが持つ。無ければ不明で、
   * 1 枚目は表示できる画像とみなす（従来どおり）。psd / clip を含む束の判定に使う
   */
  fileNames?: readonly string[];
}

/** 取り込む束の選び方の、人が触った分（null / 無し = 触っていない） */
export interface FilesChoiceOverrides {
  checked: Record<number, boolean>;
  /** setId = その束を本体 / 'none' = 本体なし / 'article' = 記事本文を本体 / null = 触っていない（既定の規則） */
  main: number | 'none' | 'article' | null;
  variantContentType: Record<number, string>;
}

/** 取り込み計画。差分の contentTypeId は必ず空でなく kind に合う。本体が記事本文のときも main は null */
export interface FilesImportPlan {
  main: number | null;
  variants: { setId: number; kind: CollectedFileKind; contentTypeId: string }[];
}

/** 確定時に配線フックが追加ページへ渡す、作品ファイル（束）の取り込み依頼 */
export interface CollectedFilesImportRequest {
  collectedId: number;
  /** attach と同じく Platform の名前（表示用） */
  platformName: string;
  externalId: string;
  plan: FilesImportPlan;
  /** plan の setId から kind を引くための、ダイアログが見ていた束の一覧 */
  sets: CollectedDialogFileSet[];
}
