import type { PrismaClient } from '../prismaClient';
import { logger } from '../logger';
import { collectedPayloadSchema } from './collectedSchema';
import { resolveCollectedPayload } from './resolveCollected';
import { buildCollectedThumbnailUrl } from '../../routes/inbox/collectedDto';
import type { CollectedResolved } from './collectedDtoTypes';
import { buildCollectedMetadata } from '../../../src/utils/collected/buildCollectedMetadata';
import { buildInitialSelection } from '../../../src/utils/fileMetadata/buildInitialSelection';
import {
  applyMetadataImport,
  type MetadataSelection
} from '../../../src/utils/fileMetadata/applyMetadataImport';
import { PURCHASE_CURRENCIES } from '../../../src/utils/pricePreset';
import { buildPlanChanges } from './planChanges';
import { validateContentTypeChange } from '../contentTypeChange';
import type {
  ApplyFieldSwitches,
  ApplyOptions,
  CollectedRow,
  ContentRow,
  PlannedRow
} from './applyPlanTypes';
import type { ProvisionalState } from './provisionalValues';
import { formatAcquiredAtOutput } from '../priceRecordAcquiredAt';

/**
 * 採録を既にある作品へ一括で反映する「計画」を組み立てる。**何も書かない。**
 *
 * ## 規則をここで作らない
 * 何を入れてよいかの判断は、取り込みダイアログが使う純関数
 * （`src/utils/fileMetadata/buildInitialSelection` と `applyMetadataImport`）を
 * **そのまま呼ぶ**。一括用の判断基準を書くと、1件ずつ確定した結果とズレたときに
 * 誰も気付けない（片方だけ直す事故が必ず起きる）。既定モードの結果は
 * 「ダイアログを開いて既定チェックのまま確定した」のと一致する。
 *
 * ## 上書きモード
 * 「欄が空のときだけ入れる」は `buildInitialSelection` が作品の現在値を見て決めている。
 * したがって上書きは**現在値を空だと思わせて同じ関数を通す**ことで表現でき、規則の分岐が増えない。
 * タグとクレジットは追加のみで、上書きモードでも既存を消さない（人が付けた分類を
 * 一括で消すと、消えたことに気付けない）。
 */

/** 一覧に出す題名。payload の title が無ければ商品 ID で代用する */
function collectedTitleOf(row: CollectedRow, payloadTitle: string | undefined): string {
  return payloadTitle?.trim() || row.externalId;
}

/** 作品の現在値を、規則の純関数が読む形へ。**空文字と undefined を混ぜない**（判定が変わる） */
function currentValuesOf(content: ContentRow) {
  return {
    title: content.title,
    publisherName: content.contentPurchase?.publisher?.name ?? '',
    // 購入の持ち主は 1 つの欄に畳まれ、空かどうかはこちらで決まる。渡さないと常に空欄扱いになる
    primaryCreatorName: content.contentPurchase?.publisher?.name ?? '',
    seriesName: content.series?.title ?? '',
    volNumber: content.volNumber === null ? '' : String(content.volNumber),
    releaseDate: content.releaseDate ? content.releaseDate.toISOString().slice(0, 10) : '',
    releasedAt: content.releasedAt ? content.releasedAt.toISOString() : null,
    url: content.url ?? '',
    hasThumbnail: content.thumbnailPath !== null,
    hasDescription: content.description !== null,
    hasListPrice: content.priceRecords.some((r) => r.priceType === 'list'),
    hasPaidPrice: content.priceRecords.some((r) => r.priceType === 'paid'),
    contentTypeId: content.contentTypeId ?? '',
    maturityRatingId: content.maturityRatingId ?? ''
  };
}

/** 上書きモードでは「欄が空」だと思わせて同じ規則を通す（分岐を増やさない） */
const EMPTY_CURRENT = {
  title: '',
  publisherName: '',
  primaryCreatorName: '',
  seriesName: '',
  volNumber: '',
  releaseDate: '',
  releasedAt: null,
  url: '',
  hasThumbnail: false,
  hasDescription: false,
  hasListPrice: false,
  hasPaidPrice: false,
  contentTypeId: '',
  maturityRatingId: ''
};

/** 人が外した項目を選択から落とす。**規則の後に当てる**（規則自体は項目の有無を知らない） */
function applySwitches(
  selection: MetadataSelection,
  fields: ApplyFieldSwitches,
  content: ContentRow
): MetadataSelection {
  // 購入の作品の持ち主（サークル / 作者）は一括では側を変えない。
  // 代表者は「作った人」で買った相手とは限らないので、サークル欄へ畳まず常に外す。
  // 作者から買った作品は、採録に publisher があってもサークル側へ切り替えない
  const isPurchase = content.contentPurchase !== null;
  const isAuthorOwned = content.contentPurchase?.authorId != null;
  return {
    ...selection,
    title: selection.title && fields.title,
    primaryCreator: isPurchase ? false : selection.primaryCreator && fields.publisher,
    publisher: isAuthorOwned ? false : selection.publisher && fields.publisher,
    seriesName: selection.seriesName && fields.series,
    volNumber: selection.volNumber && fields.volNumber,
    releaseDate: selection.releaseDate && fields.releaseDate,
    url: selection.url && fields.url,
    contentType: selection.contentType && fields.contentType,
    maturityRating: selection.maturityRating && fields.maturityRating,
    creators: selection.creators.map((on) => on && fields.creators),
    tags: fields.tags ? selection.tags : [],
    listPrice: selection.listPrice && fields.price,
    purchase: selection.purchase && fields.price,
    description: selection.description && fields.description,
    thumbnail: selection.thumbnail && fields.thumbnail
  };
}

/** 採録の解決結果（`/resolved` と同じ形）。規則の純関数はこれを読む */
export async function resolveRow(
  db: PrismaClient,
  row: CollectedRow,
  content: ContentRow
): Promise<CollectedResolved | null> {
  const parsed = collectedPayloadSchema.safeParse(JSON.parse(row.payload));
  if (!parsed.success) {
    // スキーマを後から締めた旧行。黙って空で流すと「入るものが無い」に化けるので落とす
    logger.warn('inbox/applyPlan', 'Stored collected payload does not match the schema', {
      collectedId: row.id
    });
    return null;
  }
  // 記事本文は一括反映で使わない（取り込み済みの作品の記事は書き換えない）。DTO と同じく外す
  const { articleBody, ...payload } = parsed.data;
  const resolved = await resolveCollectedPayload(db, row.platformId, payload);
  const current = currentValuesOf(content);
  return {
    collected: {
      id: row.id,
      platformId: row.platformId,
      platform: row.platform.name,
      // 一括反映は仮登録の印を使わない（applyPlanTypes の select も引いていない）ので固定値
      platformProvisional: false,
      externalId: row.externalId,
      url: row.url,
      payload,
      articleBodyLength: articleBody === undefined ? null : articleBody.length,
      missing: JSON.parse(row.missing) as string[],
      hasThumbnail: row.thumbnailPath !== null,
      thumbnailUrl: row.thumbnailPath !== null ? buildCollectedThumbnailUrl(row.id) : null,
      linkedContent: { id: content.id, title: content.title, deletedAt: null },
      moduleVersion: row.moduleVersion,
      collectedAt: row.collectedAt.toISOString(),
      receivedAt: row.receivedAt.toISOString(),
      purchased: row.purchasedAt !== null,
      // 一括反映は買い切りの計画組み立てに payload しか読まず、束（作品ファイル）は
      // 扱わない。COLLECTED_SELECT（applyPlanTypes.ts）も引いていないので固定値
      fileSetGroups: []
    },
    articleBody: null,
    resolved,
    linkedContent: { id: content.id, title: content.title, deletedAt: null },
    purchase:
      row.purchasedAt !== null && row.price !== null && row.currency !== null
        ? {
            purchasedAt: formatAcquiredAtOutput(row.purchasedAt, row.purchasedTimeKnown),
            price: Number(row.price),
            currency: row.currency,
            linked: row.priceRecordId !== null
          }
        : null,
    // プランの既定は定期購読の追加ページだけのもので、買い切りの一括反映は使わない
    planSuggestion: null,
    hasDescription: current.hasDescription,
    hasListPrice: current.hasListPrice,
    hasPaidPrice: current.hasPaidPrice,
    // 一括反映は記事を扱わない。「判定していない」なので false ではなく null
    hasCollectedArticle: null
  };
}

/**
 * 1 行の計画を組み立てる。**規則は純関数に任せ、ここは材料を渡して結果を写すだけ**。
 */
export function planRow(
  row: CollectedRow,
  content: ContentRow,
  resolved: CollectedResolved,
  masters: { knownTags: { id: number; name: string }[]; creatorTypeIds: string[] },
  options: ApplyOptions,
  provisional: ProvisionalState
): PlannedRow {
  const { metadata } = buildCollectedMetadata(resolved, {
    supportedCurrencies: PURCHASE_CURRENCIES,
    canSetListPrice: true
  });
  const currentValues = currentValuesOf(content);
  const selection = buildInitialSelection(
    metadata,
    options.overwrite ? EMPTY_CURRENT : currentValues,
    {
      // フォルダからの取り込みで仮に付けた題名は、未入力と同じに扱う
      autoTitle: provisional.title ?? '',
      knownTags: masters.knownTags,
      creatorTypeIds: masters.creatorTypeIds,
      contentTypeId: content.contentTypeId ?? '',
      // 買い切りは代表者と出版社が同じ欄を取り合う（畳んで publisher を採る）
      showPublisher: content.contentPurchase !== null
    }
  );
  const rawPatch = applyMetadataImport({
    metadata,
    selection: applySwitches(selection, options.fields, content),
    current: {
      creators: content.contentCreatorAssignments.map((a) => ({
        id: a.creatorId,
        name: a.creator.name,
        roleId: a.creatorTypeId
      })),
      tags: content.contentTagAssignments.map((a) => ({ id: a.tagId, name: a.tag.title }))
    },
    target: 'main',
    // 買い切りの代表者は持ち主へ畳まない（applySwitches で外している）。
    // purchaseAuthor は計画が読まない（planChanges.ts）
    primaryEntityKind: 'creator'
  });

  // 上書きモードは作品形式も「空欄」扱いで通るので、本物の現在値で互換性を確かめ、
  // 編集の保存（applyContentUpdate）と同じ規則で拒否されたら書き込みに入れない
  const typeError =
    rawPatch.contentTypeId === undefined
      ? null
      : validateContentTypeChange(
          content.contentTypeId,
          rawPatch.contentTypeId,
          content.path !== null,
          'main'
        );
  const { contentTypeId: _rejected, ...patchWithoutType } = rawPatch;
  const patch = typeError === null ? rawPatch : patchWithoutType;

  const { update, changes, notes, paid, list, description, thumbnailPath } = buildPlanChanges({
    patch,
    metadataPurchase: metadata.purchase,
    content,
    // 上書きモードでも「本物の現在値」から before を作る（selection に渡した EMPTY_CURRENT とは別物）
    current: {
      title: currentValues.title,
      publisherName: currentValues.publisherName,
      seriesName: currentValues.seriesName,
      volNumber: currentValues.volNumber,
      releaseDate: currentValues.releaseDate,
      releasedAt: currentValues.releasedAt,
      url: currentValues.url,
      contentTypeName: content.contentType.name,
      maturityRatingName: content.maturityRating?.name ?? ''
    },
    collectedThumbnailPath: row.thumbnailPath,
    options,
    hasPaidPrice: currentValues.hasPaidPrice,
    hasThumbnail: currentValues.hasThumbnail,
    provisional
  });

  if (typeError !== null) notes.push('作品形式は互換性が無いので変えません');

  const skipped = changes.length === 0 ? skipReason(row, notes) : null;

  return {
    plan: {
      collectedId: row.id,
      contentId: content.id,
      collectedTitle: collectedTitleOf(row, resolved.collected.payload.title),
      contentTitle: content.title,
      changes,
      notes,
      skipped
    },
    write: {
      contentId: content.id,
      collectedId: row.id,
      update: Object.keys(update).length > 0 ? update : null,
      paid,
      list,
      description,
      thumbnailPath,
      // 買った事実を入れた（作った / 上書きした）ときだけ取り込み済みの印を張る
      linkPurchase: paid !== null
    }
  };
}

/** 行ごと何も入らなかった理由。触れなかった事情（notes）があればそれを優先して見せる */
function skipReason(row: CollectedRow, notes: readonly string[]): string {
  if (notes.length > 0) return notes.join(' / ');
  if (row.priceRecordId !== null) return '既に取り込み済みです';
  return '入れるものがありません';
}
