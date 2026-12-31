// ファイル埋め込みメタデータ / 採録（ブラウザ拡張が商品ページから拾ったもの）の抽出結果。
// UI 非依存の中間表現で、フォームへの適用は applyMetadataImport が担う。
//
// 採録の payload（server/helpers/inbox/collectedSchema.ts）はこの型と同じ語彙で作られている。
// 出所が「ファイル」か「サイト」かが違うだけで行き先は同じフォームなので、後段を共通化できる。
// 採録だけが持つ項目は「採録レーン」として任意項目にまとめてあり、ファイル由来では現れない。

/** メタデータの出所。ダイアログの見出しに出す */
export type MetadataSource = 'audio' | 'comicinfo' | 'epub' | 'collected';

/** 音声1ファイル分の生タグ。music-metadata の common から必要分だけ写したもの */
export interface RawAudioTag {
  album?: string;
  albumartist?: string;
  artist?: string;
  composer?: string;
  genre?: string[];
  year?: number;
}

export interface ExtractedCreator {
  name: string;
  /**
   * 元の役割表記（Writer / artist / aut 等）。ダイアログの補助表示用であり、
   * 役割そのものの出所でもある。抽出時点では作品形式が確定していないため、
   * CreatorType への写像は resolveCreatorRoles が毎回導出する
   */
  sourceRole: string;
  /**
   * 採録レーン: サーバの役割対応表で引いた CreatorType の id。
   * undefined = ファイル由来（roleMap が導出する）/ null = 対応表に無い＝未割当として人に出す /
   * 文字列 = 対応表で引けた id
   */
  roleId?: string | null;
  /** 採録レーン: 同名のクリエイターがちょうど 1 件のときだけ。null は id 無しで名前だけ渡す */
  creatorId?: number | null;
}

export interface ExtractedMetadata {
  source: MetadataSource;
  /** 作品タイトルの第一候補 */
  title?: string;
  /** タイトルの別候補（ComicInfo の Title = 話サブタイトル等） */
  altTitle?: string;
  /**
   * 作品全体の代表者（音声の albumartist / 全曲共通の artist）。
   * purchase では「サークル / 作者」、定期購読・SNS では「作者」の必須欄へ入る。
   * ComicInfo / epub の出版社（publisher）とは別物なので混ぜない
   */
  primaryCreator?: string;
  creators: ExtractedCreator[];
  tagNames: string[];
  publisher?: string;
  seriesName?: string;
  volNumber?: number;
  /** YYYY-MM-DD。年しか無い場合は 01-01 に丸める */
  releaseDate?: string;
  /** 日時（UTC の ISO）。採録だけが持つ。ComicInfo / epub は時刻を持たない */
  releasedAt?: string;
  /** 解析対象を上限で打ち切った（音声の大量トラック時）。ダイアログで断り書きを出す */
  truncated?: boolean;

  // ---- 採録レーン（source === 'collected' のときだけ入る。resolved の応答から写す）----

  /** 商品ページの URL。フォームの url 欄へ */
  url?: string;
  /** 定価（PriceRecord の list）。currency は ISO 4217 */
  listPrice?: { price: number; currency: string };
  /**
   * 買った事実（採録と同じ行に入っている実支払額）。取り込むとフォームの購入価格欄へ入り、
   * 保存後に「この購入から取り込んだ」印が付く。**既に取り込み済みの購入は来ない**
   */
  purchase?: { price: number; currency: string; purchasedAt: string };
  /** 採録サムネイルの配信 URL。取り込むときは File 化してサムネイル欄へ */
  thumbnailUrl?: string;
  /** 説明文。基本情報の紹介文欄（Content.description）へ入る */
  description?: string;
  /**
   * 採録の記事本文（Markdown。payload.articleBody と語彙をそろえた欄）。
   * **buildCollectedMetadata は値を入れない**: 一括反映（サーバーと共有）は取り込み済みの
   * 作品だけが対象で、そこで記事を書くと「取り込み済みの作品の記事は書き換えない」に反する。
   * 取り込みで使う経路は後続の実装で別に足す
   */
  articleBody?: string;
  /**
   * tagNames と同順。サーバが TagAlias → Tag.title の順で引いた id で、未登録なら []。
   * 採録では tagNames も本来の名前にまとめてある（canonicalTags）。名前一致より優先して
   * 既定選択に使う
   */
  tagIds?: number[][];
  /** NFC 名前の完全一致で引けたときだけ（サーバは作らない） */
  publisherId?: number;
  seriesId?: number;
  /** primaryCreator と同名のクリエイターがちょうど 1 件のときだけ */
  primaryCreatorId?: number;
  /**
   * 鍵 (platformId, externalId)。選択項目ではなく、取り込むなら必ずフォームの既存欄へ入る
   * （人が見て直せる）。保存が鍵を書き、保存後の attach は同じ鍵の冪等確認になる
   */
  platformId?: number;
  externalId?: string;
  /**
   * 閲覧に必要な支援額を満たす、主たる作者の一番安いプラン（サーバが /resolved で選ぶ）。
   * 定期購読の追加ページだけが受け取れる。作者がちょうど creatorId に確定するときだけ入れる
   * （applyMetadataImport の planNameFor）。id は流さない — フォームが名前一致で planId を付ける
   */
  plan?: {
    /** 候補を引いた作者（採録の主たる作者の解決済み id） */
    creatorId: number;
    name: string;
    /** プランの月額（カタログ上の値段） */
    fee: number;
    currency: string;
    /** 候補の根拠にした採録の requiredFee */
    requiredFee: { amount: number; currency: string };
  };
  /**
   * サイト表記の作品形式（例: 「コミック」）。name は表示用、contentTypeId は用語対応表
   * （SiteTermAlias）で引けた ContentType の id。null = 対応表に無い＝未割当
   */
  workFormat?: { name: string; contentTypeId: string | null };
  /**
   * サイト表記のレーティング（例: 「R18」）。name は表示用、maturityRatingId は用語対応表で
   * 引けた MaturityRating の id。null = 対応表に無い＝未割当
   */
  ageRating?: { name: string; maturityRatingId: string | null };
}
