// 取り込みダイアログの選択状態を、フォームへ当てるパッチへ変換する。純関数。
// フォーム側の setter 呼び出しは呼び出し元（配線フック）の責務。

import type { ExtractedMetadata } from './types';
import { UNASSIGNED_ROLE } from './resolveCreatorRoles';

export interface MetadataSelectionTag {
  id: number | null;
  name: string;
  primaryParentTitle?: string | null;
}

export interface MetadataSelectionCreator {
  id: number | null;
  name: string;
  roleId: string;
}

export interface MetadataSelection {
  title: boolean;
  /** primary = ComicInfo の Series 等 / alt = Title 等の別候補 */
  titleSource: 'primary' | 'alt';
  /** 音声の代表アーティスト。反映先の欄はページによって変わる */
  primaryCreator: boolean;
  publisher: boolean;
  seriesName: boolean;
  volNumber: boolean;
  releaseDate: boolean;
  /** metadata.creators と同じ並びのチェック状態 */
  creators: boolean[];
  /** metadata.creators と同じ並びのロール（ダイアログで変更可能） */
  creatorRoles: string[];
  /** 選択済みタグ。既存タグ UI と同じ形で持つ */
  tags: MetadataSelectionTag[];
  // 採録レーン。ファイル由来では metadata 側に値が無いので常に false
  url: boolean;
  listPrice: boolean;
  /** 買った事実（採録の購入）を取り込むか。外すと購入価格はどこにも記録されない */
  purchase: boolean;
  thumbnail: boolean;
  description: boolean;
  /** 採録の記事本文（Markdown）。保存後に kind='post' の記事として作る */
  articleBody: boolean;
  /** 採録レーン: 必要額を満たすプラン（定期購読の追加ページ）。候補があれば既定 ON */
  plan: boolean;
  /** 採録レーン: サイト表記の作品形式（対応表で引けた ContentType）。未割当なら常に false */
  contentType: boolean;
  /** 採録レーン: サイト表記のレーティング（対応表で引けた MaturityRating）。未割当なら常に false */
  maturityRating: boolean;
}

export interface MetadataPatch {
  /** ダイアログで確定した作品形式。main はフォーム、variant はスロットへ入る */
  contentTypeId?: string;
  /** 採録の作品形式レーンで引けたときだけ。MaturityRating の欄はページ共通で1つ */
  maturityRatingId?: string;
  /** 必須欄で直接確定した代表者。候補から選んだときだけ id が非 null */
  primaryEntity?: { id: number | null; name: string };
  title?: string;
  /** 必須欄（purchase = サークル / 作者、定期購読・SNS = 作者）へ入れる代表者 */
  primaryCreatorName?: string;
  publisherName?: string;
  /**
   * 購入の作者（サークルでなく作者から買った）。購入ページで、採録に publisher が無く
   * 代表者だけあるときに入る。id は代表者をクリエイターとして引けたときだけ非 null
   */
  purchaseAuthor?: { id: number | null; name: string };
  /** 採録レーンで出版社が引けたとき。bridge は selectPublisher があれば id ごと確定する */
  publisherId?: number;
  seriesName?: string;
  volNumber?: string;
  releaseDate?: string;
  /** 日時（UTC の ISO）。届いたときだけ。日付と一緒に載る */
  releasedAt?: string;
  creators?: MetadataSelectionCreator[];
  tags?: MetadataSelectionTag[];
  // ---- 採録レーン（main のみ）----
  url?: string;
  listPrice?: { price: number; currency: string };
  /** 取り込む買った事実。追加ページは購入価格欄へ、編集ページは保存後に paid を作る */
  purchase?: { price: number; currency: string; purchasedAt: string };
  /** 配信 URL。配線側が File 化してサムネイル欄へ入れる */
  thumbnailUrl?: string;
  /** 基本情報の紹介文欄（Content.description）へ入れる */
  description?: string;
  /** 保存後に kind='post' の記事として作る本文（フォームの欄ではない） */
  articleBody?: string;
  /** プラン名。フォームの既存欄が名前一致で planId を付ける。作者が候補の作者に確定するときだけ */
  planName?: string;
  /** 鍵。選択に関係なく、採録由来なら必ず入る（判断 4-1: 人が見て直せる既存欄へ） */
  platformId?: number;
  externalId?: string;
}

interface ApplyParams {
  metadata: ExtractedMetadata;
  selection: MetadataSelection;
  current: {
    creators: MetadataSelectionCreator[];
    tags: MetadataSelectionTag[];
    /** フォームの現在の作者の id（候補から確定していれば）。プランの作者判定に使う */
    primaryCreatorId?: number | null;
  };
  /** variant スロットはタイトル等を持たないので作者・タグだけ当てる */
  target: 'main' | 'variant';
  /**
   * 代表者（primaryCreator）が入る欄。購入ページは 'purchaseOwner'（購入の持ち主 = サークルか作者）。
   * 省略時は 'creator'（定期購読・SNS の作者欄）
   */
  primaryEntityKind?: 'creator' | 'purchaseOwner';
}

/**
 * 単一の「作者名」フィールド（定期購読 / SNS の必須項目）に入れる代表者を選ぶ。
 * 作画や音楽ではなく原作者を優先する。
 */
export function pickPrimaryAuthorName(creators: MetadataSelectionCreator[]): string | undefined {
  const author = creators.find((c) => c.roleId === 'author');
  return (author ?? creators[0])?.name;
}

/**
 * 取り込み後に必須欄（作者）がどのクリエイターになるか。作者の行を取り込むならその id、
 * 取り込まないなら**フォームの現在の作者**（候補から選んで確定した id）のまま。
 * id が無い（名前だけ・空）は null
 */
export function effectiveAuthorId(
  metadata: Pick<ExtractedMetadata, 'primaryCreator' | 'primaryCreatorId'>,
  primaryCreatorSelected: boolean,
  currentAuthorId: number | null | undefined
): number | null {
  if (primaryCreatorSelected && metadata.primaryCreator) return metadata.primaryCreatorId ?? null;
  return currentAuthorId ?? null;
}

/**
 * 入れるプラン名。**確定後の作者がちょうど候補の作者のときだけ**返す。
 * プランは作者に属する（同名プランは作者ごとに別物）ので、作者が別人・未確定のまま
 * 名前だけ入れると、フォームが別人のプランへ結んでしまう。
 * 作者の行を外した / 作者が別人のときは、カード（buildReadyCards）も同じ関数で隠す
 * （画面に見えている値 = 入る値）
 */
export function planNameFor(
  metadata: ExtractedMetadata,
  selection: Pick<MetadataSelection, 'plan'>,
  authorId: number | null
): string | undefined {
  const { plan } = metadata;
  if (!selection.plan || !plan) return undefined;
  return authorId === plan.creatorId ? plan.name : undefined;
}

/** 既存リストへ追加した結果を返す。追加が無ければ undefined（＝そのフィールドを触らない） */
function appended<T>(current: T[], additions: T[], keyOf: (item: T) => string): T[] | undefined {
  const seen = new Set(current.map(keyOf));
  const fresh = additions.filter((item) => {
    const key = keyOf(item);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return fresh.length > 0 ? [...current, ...fresh] : undefined;
}

function selectedCreators(
  metadata: ExtractedMetadata,
  selection: MetadataSelection
): MetadataSelectionCreator[] {
  return (
    metadata.creators
      .map((creator, i) => ({
        // 採録レーンで同名がちょうど 1 件のときだけ id が来る。null は名前だけ渡す既存規約
        id: creator.creatorId ?? null,
        name: creator.name,
        roleId: selection.creatorRoles[i] ?? 'author',
        checked: selection.creators[i] ?? false
      }))
      // 未割当（役割を人が選んでいない）行は、チェックが付いていても書かない
      .filter((c) => c.checked && c.roleId !== UNASSIGNED_ROLE)
      .map(({ checked: _checked, ...creator }) => creator)
  );
}

export function applyMetadataImport({
  metadata,
  selection,
  current,
  target,
  primaryEntityKind = 'creator'
}: ApplyParams): MetadataPatch {
  const patch: MetadataPatch = {};

  // 同名でも役割が違えば別人なので、重複判定は役割込みで行う
  const creators = appended(
    current.creators,
    selectedCreators(metadata, selection),
    (c) => `${c.roleId}\0${c.name}`
  );
  if (creators) patch.creators = creators;

  const tags = appended(current.tags, selection.tags, (t) => t.name);
  if (tags) patch.tags = tags;

  if (target === 'variant') return patch;

  // 採録の作品形式・レーティング。既存の「compatible な形式から選ぶ」ラジオ経路
  // （buildImportPatch の state.contentTypeId）は本関数のあとに重なるので、
  // ユーザーがラジオを触っていればそちらが勝つ（衝突しない）
  if (selection.contentType && metadata.workFormat?.contentTypeId) {
    patch.contentTypeId = metadata.workFormat.contentTypeId;
  }
  if (selection.maturityRating && metadata.ageRating?.maturityRatingId) {
    patch.maturityRatingId = metadata.ageRating.maturityRatingId;
  }

  const title = selection.titleSource === 'alt' ? metadata.altTitle : metadata.title;
  if (selection.title && title) patch.title = title;
  if (
    selection.primaryCreator &&
    metadata.primaryCreator &&
    primaryEntityKind === 'purchaseOwner'
  ) {
    if (metadata.source === 'collected') {
      // 採録で publisher が無いのは「作者から買った」ケース。代表者は購入の作者へ入れる
      // （クリエイターとして引いた id がそのまま使える）。publisher があれば下の行が勝つ
      patch.purchaseAuthor = {
        id: metadata.primaryCreatorId ?? null,
        name: metadata.primaryCreator
      };
    } else {
      // ファイル由来（音声の albumartist 等）は従来どおりサークルへ。primaryCreatorId は
      // クリエイターの id なので Publisher の欄へは持ち込まず、名前だけ渡す
      patch.publisherName = metadata.primaryCreator;
    }
  } else if (selection.primaryCreator && metadata.primaryCreator) {
    patch.primaryCreatorName = metadata.primaryCreator;
    // 引けた id は既存の primaryEntity（必須欄の確定値）で運ぶ。必須欄で直接確定した値は
    // buildImportPatch が後から上書きするので、こちらが勝つことは無い
    if (metadata.primaryCreatorId !== undefined) {
      patch.primaryEntity = { id: metadata.primaryCreatorId, name: metadata.primaryCreator };
    }
  }
  const planName = planNameFor(
    metadata,
    selection,
    effectiveAuthorId(metadata, selection.primaryCreator, current.primaryCreatorId)
  );
  if (planName !== undefined) patch.planName = planName;
  if (selection.publisher && metadata.publisher) {
    delete patch.purchaseAuthor;
    patch.publisherName = metadata.publisher;
    if (metadata.publisherId !== undefined) patch.publisherId = metadata.publisherId;
  }
  if (selection.seriesName && metadata.seriesName) patch.seriesName = metadata.seriesName;
  if (selection.volNumber && metadata.volNumber != null) {
    patch.volNumber = String(metadata.volNumber);
  }
  if (selection.releaseDate && metadata.releaseDate) {
    patch.releaseDate = metadata.releaseDate;
    if (metadata.releasedAt) patch.releasedAt = metadata.releasedAt;
  }

  if (selection.url && metadata.url) patch.url = metadata.url;
  if (selection.listPrice && metadata.listPrice) patch.listPrice = metadata.listPrice;
  if (selection.purchase && metadata.purchase) patch.purchase = metadata.purchase;
  if (selection.thumbnail && metadata.thumbnailUrl) patch.thumbnailUrl = metadata.thumbnailUrl;
  if (selection.description && metadata.description) patch.description = metadata.description;
  if (selection.articleBody && metadata.articleBody) patch.articleBody = metadata.articleBody;
  // 鍵は選択項目ではない。採録由来なら必ず載せる（ファイル由来は持たないのでキーごと現れない）
  if (metadata.platformId !== undefined) patch.platformId = metadata.platformId;
  if (metadata.externalId !== undefined) patch.externalId = metadata.externalId;

  return patch;
}
