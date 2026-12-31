/**
 * 採録（`/api/inbox/collected*`）の応答型。
 *
 * **Prisma も他の server モジュールも import しない純粋な型ファイル**（`attachTypes.ts` と同じ規約）。
 * フロントの API クライアントと、採録を扱う純関数（`src/utils/collected/`）、そして一括反映を
 * 組み立てるサーバ自身が、**同じ型を import する**。
 *
 * `src/services/api/inboxApi.ts` に置いていた頃は、サーバからそれを読むと `fetch` 依存の型まで
 * 引き込んでしまい（server の tsconfig は DOM lib を持たない）、一括反映がフロントの純関数を
 * 再利用できなかった。型の置き場所を境界の中立側へ寄せて解いている。
 */
import type { CollectedPayload } from './collectedSchema';
import type { CollectedFileKind } from './files/collectedFilesSchema';

/** 採録と同じ鍵 (platformId, externalId) を持つ作品。ゴミ箱の作品も鍵を握っているので deletedAt 付きで返る */
export interface CollectedLinkedContent {
  id: number;
  title: string;
  deletedAt: string | null;
}

/** pending / complete の束（CollectedFileSet）で共通する要約列 */
interface CollectedFileSetSummaryBase {
  setId: number;
  kind: CollectedFileKind;
  fileCount: number;
  totalBytes: number;
}

/** 完了済みの束。作品へ取り込み済みなら imported が付く（取り込んでも行は残り、実体だけ消える） */
export interface CollectedCompleteFileSet extends CollectedFileSetSummaryBase {
  completedAt: string;
  imported: { contentId: number | null; at: string } | null;
}

/** 受信途中の束 */
export interface CollectedPendingFileSet extends CollectedFileSetSummaryBase {
  createdAt: string;
  /** 今まさに tusd と通信しているか（S1 の記録。DB ではなくメモリ由来。サーバ再起動で消える） */
  active: boolean;
  /**
   * 作成から24時間以上経った（放置 = ストレージ掃除の対象）。規則はサーバーだけが持ち
   * （掃除と同じ定数 `INBOX_FILE_STALE_MS`）、画面はこの印を見るだけ。
   * **通信中（`active`）なら stale は false** — 実際に動いているものを「止まっている」扱いにしない
   */
  stale: boolean;
}

/**
 * kind ごとの束の群。束のある kind だけが、表示の順（`FILE_SET_KIND_DISPLAY_ORDER`）で並ぶ。
 * 1 採録・1 kind につき complete / pending は高々 1 行ずつ
 */
export interface CollectedFileSetGroup {
  kind: CollectedFileKind;
  complete: CollectedCompleteFileSet | null;
  pending: CollectedPendingFileSet | null;
}

export interface CollectedItem {
  id: number;
  platformId: number;
  /** Platform マスタの名前。attach は名前で受けるのでこれをそのまま渡す */
  platform: string;
  /** 拡張の投函から自動作成されたままで、人がまだ確認していない（Platform.provisional） */
  platformProvisional: boolean;
  externalId: string;
  url: string;
  /**
   * サーバの zod スキーマの型をそのまま使う（写すと片方だけ増えて実機で落ちる）。
   * **記事本文（articleBody）は外す** — 一覧に最大 20 万文字 × 件数が載るため。
   * 本文は `CollectedResolved.articleBody`（/resolved）だけが返す
   */
  payload: Omit<CollectedPayload, 'articleBody'>;
  /** 記事本文の文字数。本文が無ければ null（一覧は本文を持たないので、有無と長さはこれで見る） */
  articleBodyLength: number | null;
  /** required と宣言したのに取れなかった項目名。空でなければ「壊れた採録」 */
  missing: string[];
  hasThumbnail: boolean;
  /** hasThumbnail なら配信口の URL、無ければ null */
  thumbnailUrl: string | null;
  linkedContent: CollectedLinkedContent | null;
  moduleVersion: number;
  collectedAt: string;
  receivedAt: string;
  /** 買った事実が採録に付いているか。日時・金額は返さない（money:read の枠） */
  purchased: boolean;
  /**
   * kind ごとの束の群（束のある kind だけ・表示の順）。**DB だけで作る**（ディスクは読まない）。
   * 1 採録・1 kind につき complete / pending は高々1行ずつ（`@@unique([collectedId, state])`）
   */
  fileSetGroups: CollectedFileSetGroup[];
}

/**
 * `GET /inbox/collected/:id/files` の応答（作品ファイルの詳細）。一覧・単品の要約
 * `fileSetGroups` と違い、ディスクまで読んで膨らませる（届いた数・欠け・放置の印）。
 * 画面（右パネル・取り込み）がこの型を import して使う（写さない）
 */
export interface CollectedCompleteFileSetDetail extends CollectedCompleteFileSet {
  /**
   * 置き場にある実ファイル。取り込み済みは実体を消してあるので空。
   * `name` は保存名（`0001.png` など）。`originalName` は宣言に付いていた元のファイル名で、
   * audio / video / other の束で名前があった時だけある（画面に見せるだけの値）。
   * `page` は元の作品での 1 始まりのページ番号で、宣言に付いていた時だけある
   * （拡張が一部のページだけを送った束。無ければ位置どおり 1, 2, 3… とみなす）
   */
  files: { index: number; name: string; bytes: number; page?: number; originalName?: string }[];
  /** 宣言のうち置き場に無い位置（0 始まり）。空でなければ実体が欠けている */
  missing: number[];
}

export interface CollectedPendingFileSetDetail extends CollectedPendingFileSet {
  /** 揃った数（進捗バーの分子） */
  received: number;
  /**
   * 揃ったファイルの宣言バイト数の合計 + 通信中のアップロードの tusd 一時ファイルの現在サイズ
   * （進捗バーがバイト単位でも描けるように。`totalBytes` で頭打ちする）
   */
  receivedBytes: number;
}

/** `groups` の 1 要素（詳細版）。`CollectedFileSetGroup` と同じ並び・同じ kind の順 */
export interface CollectedFileSetGroupDetail {
  kind: CollectedFileKind;
  complete: CollectedCompleteFileSetDetail | null;
  pending: CollectedPendingFileSetDetail | null;
}

export interface CollectedFilesDetail {
  /** kind ごとの群（束のある kind だけ・表示の順） */
  groups: CollectedFileSetGroupDetail[];
}

/** `POST /inbox/collected/:id/files/stage` の応答 */
export interface CollectedFilesStageResult {
  /** staging に置いたファイル数（既に取り込み済みなら 0） */
  staged: number;
  /** 同じ作品へ既に取り込み済みだった（呼び出し側は finalize を飛ばせる） */
  alreadyImported: boolean;
}

/**
 * 状態 4 択バッジ（すべて / 未紐付け / 紐付け済み / 壊れている）の内訳。
 * `platform` と `q` を当てた母集団で数え、`linked` / `broken` の絞り込みは無視する
 * （バッジは「今の母集団の中の内訳」であって「絞り込んだ後の件数」ではない）。
 * `unlinked + linked === all`。`broken` は missing の有無という別軸なので合計には含まない。
 */
export interface CollectedCounts {
  all: number;
  unlinked: number;
  linked: number;
  broken: number;
}

export interface CollectedListResponse {
  items: CollectedItem[];
  total: number;
  page: number;
  pageSize: number;
  counts: CollectedCounts;
}

/** 一覧の `?countOnly=1`。絞り込み後の件数だけ（items / counts は返さない） */
export interface CollectedTotalResponse {
  total: number;
}

export interface CollectedResolvedCreator {
  name: string;
  sourceRole: string;
  /** 対応表で引けた CreatorType の id。未登録の表記は null（＝未割当としてダイアログに出す） */
  roleId: string | null;
  /** 同名がちょうど 1 件のときだけ。null は「id 無しで名前だけ渡す」 */
  creatorId: number | null;
  /** 保存に使う名前。サイトの表記と違うとき（末尾の告知を除いた・告知違いで引けた）だけ */
  creatorName?: string;
}

/** `GET /inbox/collected/:id/resolved` の応答。サーバは引くだけで何も書かない */
export interface CollectedResolved {
  collected: CollectedItem;
  /** 記事本文（Markdown）。無ければ null。取り込みダイアログが使う。一覧・単品には載らない */
  articleBody: string | null;
  resolved: {
    /** payload.creators と同順 */
    creators: CollectedResolvedCreator[];
    primaryCreator: {
      name: string;
      creatorId: number | null;
      /** サイト上の ID の対応表で決まったときだけ 'externalId'（名前で引いたときは無い） */
      matchedBy?: 'externalId';
      /** マスタ上の名前か、末尾の告知を除いた名前。サイトの表記と違うときに、作者欄へこれを入れる */
      creatorName?: string;
    } | null;
    /**
     * payload.tagNames と同順。別名が複数 id を指すなら全部、未登録は []。
     * tagTitles は tagIds と同順の、マスタ上の（本来の）名前
     */
    tags: { name: string; tagIds: number[]; tagTitles: string[] }[];
    publisher: {
      name: string;
      id: number | null;
      /** サイト上の ID の対応表で決まったときだけ 'externalId'（名前で引いたときは無い） */
      matchedBy?: 'externalId';
      /** ID で決まったときのマスタ上の名前。フォームの出版社欄にはこれが入る（表示 = 保存） */
      publisherName?: string;
    } | null;
    series: { name: string; id: number | null } | null;
    /**
     * payload.workFormat が無ければ null。対応表（SiteTermAlias, kind='workFormat'）で引けた
     * ContentType の id は contentTypeId、無ければ null（＝未割当）
     */
    workFormat: { name: string; contentTypeId: string | null } | null;
    /** payload.ageRating が無ければ null。同上 */
    ageRating: { name: string; maturityRatingId: string | null } | null;
  };
  linkedContent: CollectedLinkedContent | null;
  /**
   * 買った事実。**この口だけ金額を返す**（money:read。採録の一覧・単品には金額が無い）。
   * 買っていない商品は null。`linked` は既に人が作品へ取り込んだか
   */
  purchase: CollectedPurchase | null;
  /**
   * 採録の requiredFee（閲覧に必要な支援額）を満たす、主たる作者の一番安いプラン。
   * 取り込みダイアログが定期購読の追加ページでプランの既定に入れる。**この口だけ**月額を返す
   * （money:read）。必要額が無い・作者が未解決・該当なしは null。`?contentId=` 指定時と一括反映では常に null
   */
  planSuggestion: CollectedPlanSuggestion | null;
  /** contentId 指定時のみ。紹介文（Content.description）が既にあるか（あれば再取り込みで上書きしない） */
  hasDescription: boolean | null;
  /** contentId 指定時のみ。priceType='list' の PriceRecord が既にあるか（あれば再取り込みで増やさない） */
  hasListPrice: boolean | null;
  /** contentId 指定時のみ。priceType='paid' が既にあるか（あれば購入の取り込みを既定 OFF にする） */
  hasPaidPrice: boolean | null;
  /**
   * contentId 指定時のみ。この採録から作った記事（Content.articleCollectedId）が既にあるか。
   * あれば記事本文の取り込みを既定 OFF にして、編集ページで同じ記事を二重に作らない
   */
  hasCollectedArticle: boolean | null;
}

/** `CollectedResolved.planSuggestion`。creatorId は候補を引いた作者（主たる作者の解決済み id） */
export interface CollectedPlanSuggestion {
  creatorId: number;
  planId: number;
  name: string;
  /** プランの月額（カタログ上の値段） */
  fee: number;
  currency: string;
  /** 候補の根拠にした採録の requiredFee */
  requiredFee: { amount: number; currency: string };
}

/** 採録と同じ行に入っている「買った事実」。金額を返すのは /resolved だけ */
export interface CollectedPurchase {
  /** 買った時点。ISO 8601 の日時か、時刻不明なら `YYYY-MM-DD`（暦の日付）。画面は形で読み分ける */
  purchasedAt: string;
  /** 実際に支払った額。商品ページの表示価格（payload.price）とは別物 */
  price: number;
  currency: string;
  /** 既に人が作品へ取り込んだか。true なら再取り込みで支出を増やさない */
  linked: boolean;
}
