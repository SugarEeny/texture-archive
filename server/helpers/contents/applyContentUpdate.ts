import { Prisma } from '../prismaClient';
import type { PrismaClient } from '../prismaClient';
import { resolveSeries, resolveCreator } from '../entityResolver';
import { hasOwnerRef, resolvePurchaseOwner } from './purchaseOwner';
import { addAuthorAssignmentIfMissing, syncCreators, syncTags } from '../syncAssignments';
import { HttpError } from '../HttpError';
import { mapPrismaError } from '../prismaErrorHandler';
import { normalizeDescription, type ContentUpdateBody } from '../../routes/contents/updateSchema';
import { invalidateContentRating } from '../../middleware/accessScope';
import { invalidateTitleIndexCache } from '../titleCarryover/titleIndexCache';
import { COMPAT_GROUPS, validateContentTypeChange } from '../contentTypeChange';
import { releaseColumnsForUpdate } from './releaseColumns';

/**
 * 作品の更新を実際に書く処理。**HTTP の関心（検証・アップロード中ガード・応答）は持たない**。
 *
 * `PUT /contents/:id` から切り出したのは、採録の一括反映（`server/helpers/inbox/`）が
 * **同じ経路で書く**ため。一括側が自前で content.update を書くと、NFC 正規化・名前からの
 * マスタ解決・視聴制限キャッシュの無効化・題名索引の破棄といった副作用が片方だけ抜ける。
 */

/**
 * 採録の一括反映は 1 行 1 トランザクションで書くため、`db.$transaction` のコールバック
 * （`Prisma.TransactionClient`）でも呼べるようにする（`linkedContents.ts` の QueryableDb と同じ理由）。
 */
type Db = PrismaClient | Prisma.TransactionClient;

/** 更新の付随的な振る舞い。呼び出し元によって変えたいものだけ持つ */
export interface ApplyContentUpdateOptions {
  /**
   * `accessedAt` を今に進めるか。**人が1件を編集したときだけ true**（既定）。
   * 一括反映で進めると「最終アクセス」の並びが数千件まとめて今日になり、
   * 「最近見たもの」が全滅する（並び替えの意味が消える）
   */
  touchAccessedAt?: boolean;
}

export async function getAndValidateCurrentType(
  id: number,
  updates: ContentUpdateBody,
  db: Db
): Promise<string | null> {
  let currentContentTypeId: string | null = null;
  if (updates.contentTypeId !== undefined || Array.isArray(updates.variantUpdates)) {
    // path の有無が「finalize 済みか」の唯一のシグナル（専用のフラグ列は無い）
    const current = await db.content.findUnique({
      where: { id },
      select: { contentTypeId: true, path: true }
    });
    if (!current) throw new HttpError(404, 'Content not found');
    currentContentTypeId = current.contentTypeId;
    if (updates.contentTypeId !== undefined) {
      const msg = validateContentTypeChange(
        currentContentTypeId,
        updates.contentTypeId || null,
        current.path != null,
        'main'
      );
      if (msg) throw new HttpError(400, msg);
    }
  }
  return currentContentTypeId;
}

async function applyContentCoreFields(
  id: number,
  updates: ContentUpdateBody,
  db: Db,
  touchAccessedAt: boolean
): Promise<void> {
  const contentData: Prisma.ContentUncheckedUpdateInput = touchAccessedAt
    ? { accessedAt: new Date() }
    : {};
  // NFC 正規化: NFD 入力（macOS ファイル名由来等）でも検索（NFC 正規化済み）とマッチさせる
  if (updates.title !== undefined) contentData.title = updates.title.normalize('NFC');
  if (updates.score !== undefined) contentData.score = updates.score;
  if (updates.volNumber !== undefined) contentData.volNumber = updates.volNumber;
  if (updates.seriesId !== undefined) contentData.seriesId = updates.seriesId ?? null;
  if (updates.seriesName !== undefined) {
    contentData.seriesId = updates.seriesName
      ? await resolveSeries({ name: updates.seriesName }, db)
      : null;
  }
  if (updates.contentTypeId !== undefined && updates.contentTypeId)
    contentData.contentTypeId = updates.contentTypeId;
  if (updates.maturityRatingId !== undefined)
    contentData.maturityRatingId = updates.maturityRatingId || null;
  Object.assign(
    contentData,
    await releaseColumnsForUpdate(updates, () =>
      db.content.findUnique({ where: { id }, select: { releaseDate: true, releasedAt: true } })
    )
  );
  if (updates.thumbnailPath !== undefined)
    contentData.thumbnailPath = updates.thumbnailPath ?? null;
  if (updates.platformId !== undefined) contentData.platformId = updates.platformId ?? null;
  if (updates.externalId !== undefined) contentData.externalId = updates.externalId?.trim() || null;
  if (updates.url !== undefined) contentData.url = updates.url?.trim() || null;
  if (updates.label !== undefined) contentData.label = updates.label ?? null;
  if (updates.description !== undefined)
    contentData.description = normalizeDescription(updates.description);
  if (updates.readingDirection !== undefined)
    contentData.readingDirection = updates.readingDirection;
  try {
    await db.content.update({ where: { id }, data: contentData });
  } catch (e) {
    // (platformId, externalId) の複合 unique。他の作品と衝突したときだけ飛ぶ
    // （同じ値を自分へ書き直しても同一行なので P2002 にはならない）
    mapPrismaError(e, {
      duplicate: '同じプラットフォームに同じ作品IDの作品が既にあります'
    });
  }
  // 視聴制限の単品ガードは contentId → maturityRatingId をキャッシュするため、
  // レーティングを変更したら捨てる（変更が無くても安全側で無効化してよい）
  invalidateContentRating(id);
  if (updates.maturityRatingId !== undefined) {
    await propagateRatingToArticles(id, contentData.maturityRatingId as string | null, db);
  }
  // タイトルを書き換えた可能性があるので引き継ぎ候補の索引も捨てる
  invalidateTitleIndexCache();
}

/**
 * 本体の視聴制限が変わったら、子の記事へ同じ値を写す。子の記事の画面には視聴制限の欄が無いため。
 * 子自身の PUT や、他の形式のバリアントは対象外（今のまま）。
 */
async function propagateRatingToArticles(
  id: number,
  maturityRatingId: string | null,
  db: Db
): Promise<void> {
  const self = await db.content.findUnique({ where: { id }, select: { parentContentId: true } });
  if (!self || self.parentContentId !== null) return;
  const where = { parentContentId: id, contentTypeId: 'article' };
  const children = await db.content.findMany({ where, select: { id: true } });
  if (children.length === 0) return;
  await db.content.updateMany({ where, data: { maturityRatingId } });
  // 視聴制限の単品ガードは子の id でもキャッシュするので、子の分も捨てる
  for (const child of children) invalidateContentRating(child.id);
}

async function applyVariantLabels(
  variantLabels: { id: number; label: string | null }[],
  db: Db
): Promise<void> {
  for (const { id: vId, label } of variantLabels) {
    await db.content.update({ where: { id: vId }, data: { label: label ?? null } });
  }
}

async function applyVariantUpdates(
  updates: ContentUpdateBody,
  currentContentTypeId: string | null,
  db: Db
): Promise<void> {
  const effectiveParentTypeId: string | null =
    updates.contentTypeId !== undefined ? updates.contentTypeId || null : currentContentTypeId;

  // バリアント自身の現在値も判定に要るので 1 クエリでまとめて引く（ループ内 findUnique にしない）
  const variantIds = (updates.variantUpdates ?? []).map((vu) => vu.id);
  const currentVariants = new Map(
    variantIds.length > 0
      ? (
          await db.content.findMany({
            where: { id: { in: variantIds } },
            select: { id: true, contentTypeId: true, path: true }
          })
        ).map((v) => [v.id, v])
      : []
  );

  for (const vu of updates.variantUpdates ?? []) {
    if (vu.contentTypeId && effectiveParentTypeId) {
      const parentGroup = COMPAT_GROUPS[effectiveParentTypeId];
      const variantGroup = COMPAT_GROUPS[vu.contentTypeId];
      if (parentGroup && variantGroup && parentGroup !== variantGroup) {
        throw new HttpError(400, 'バリアントの作品形式が親作品と互換性がありません');
      }
    }
    const currentVariant = currentVariants.get(vu.id);
    if (vu.contentTypeId && currentVariant) {
      const msg = validateContentTypeChange(
        currentVariant.contentTypeId,
        vu.contentTypeId,
        currentVariant.path != null,
        'variant'
      );
      if (msg) throw new HttpError(400, msg);
    }
    const vuData: Prisma.ContentUncheckedUpdateInput = {};
    if (vu.contentTypeId !== undefined && vu.contentTypeId) vuData.contentTypeId = vu.contentTypeId;
    if (vu.maturityRatingId !== undefined) vuData.maturityRatingId = vu.maturityRatingId || null;
    if (vu.score !== undefined) vuData.score = vu.score;
    if (Object.keys(vuData).length > 0) {
      await db.content.update({ where: { id: vu.id }, data: vuData });
      // 単品ガードはバリアントの id でもレーティングを覚えるので、本体と同じく捨てる
      invalidateContentRating(vu.id);
    }
    if (vu.creators !== undefined) await syncCreators(vu.id, vu.creators, db);
    if (vu.tags !== undefined) await syncTags(vu.id, vu.tags, db);
  }
}

async function applyPurchaseUpdate(
  id: number,
  purchase: NonNullable<ContentUpdateBody['purchase']>,
  db: Db
): Promise<void> {
  // どちらの指定も無ければ変更なし。両方は updateSchema が弾いている
  if (!hasOwnerRef(purchase.publisher) && !hasOwnerRef(purchase.author)) return;
  const existingPurchase = await db.contentPurchase.findUnique({ where: { contentId: id } });
  if (!existingPurchase) return;
  // 片方を入れ、もう片方を null にする。ファイルの置き場所（Content.path）は動かさない
  const owner = await resolvePurchaseOwner(purchase, db);
  await db.contentPurchase.update({ where: { contentId: id }, data: owner });
}

/**
 * 作品の作者（購入の作者・サブスクの作者・SNS の作者）を著者クレジットへ入れ直す。
 * 作者の著者の行は画面のクレジット一覧で伏せる（mapCreatorList）ので、編集画面が上書きで
 * 送る一覧には入っておらず、入れ直さないと保存のたびに消える。作成時と同じく著者にする
 */
async function ensureMainAuthorCredited(id: number, db: Db): Promise<void> {
  const [purchase, subscription, socialMedia] = await Promise.all([
    db.contentPurchase.findUnique({ where: { contentId: id }, select: { authorId: true } }),
    db.contentSubscription.findUnique({ where: { contentId: id }, select: { authorId: true } }),
    db.contentSocialMedia.findUnique({ where: { contentId: id }, select: { authorId: true } })
  ]);
  const authorId = purchase?.authorId ?? subscription?.authorId ?? socialMedia?.authorId ?? null;
  if (authorId != null) await addAuthorAssignmentIfMissing(id, authorId, db);
}

async function applySubscriptionUpdate(
  id: number,
  subscription: NonNullable<ContentUpdateBody['subscription']>,
  db: Db
): Promise<void> {
  const existingSub = await db.contentSubscription.findUnique({ where: { contentId: id } });
  if (!existingSub) return;
  const subData: Prisma.ContentSubscriptionUncheckedUpdateInput = {};
  if (subscription.authorName !== undefined || subscription.authorId !== undefined) {
    const authorId =
      subscription.authorName || subscription.authorId
        ? await resolveCreator({ id: subscription.authorId, name: subscription.authorName }, db)
        : null;
    if (authorId != null) subData.authorId = authorId;
  }
  // キーが来たときだけ触る。null は「プランを外す」で、省略は「変更しない」
  if (subscription.planId !== undefined) subData.planId = subscription.planId;
  await db.contentSubscription.update({ where: { contentId: id }, data: subData });
}

async function applySocialMediaUpdate(
  id: number,
  socialMedia: NonNullable<ContentUpdateBody['socialMedia']>,
  db: Db
): Promise<void> {
  const existingSocialMedia = await db.contentSocialMedia.findUnique({ where: { contentId: id } });
  if (!existingSocialMedia) return;
  if (socialMedia.authorName === undefined && socialMedia.authorId === undefined) return;
  const authorId =
    socialMedia.authorName || socialMedia.authorId
      ? await resolveCreator({ id: socialMedia.authorId, name: socialMedia.authorName }, db)
      : null;
  if (authorId != null) {
    await db.contentSocialMedia.update({ where: { contentId: id }, data: { authorId } });
  }
}

/**
 * 検証済みのボディを作品へ書く。**呼ぶ前に `contentUpdateSchema` を通しておくこと**
 * （この関数は形の検証をしない）。
 *
 * 順序に意味がある: 本体 → バリアント → プラットフォーム固有 → クレジット / タグ。
 * 本体の作品形式を先に確定させないと、バリアントの互換判定が古い型で走る。
 */
export async function applyContentUpdate(
  db: Db,
  id: number,
  updates: ContentUpdateBody,
  options: ApplyContentUpdateOptions = {}
): Promise<void> {
  const currentContentTypeId = await getAndValidateCurrentType(id, updates, db);

  await applyContentCoreFields(id, updates, db, options.touchAccessedAt ?? true);
  if (Array.isArray(updates.variantLabels)) await applyVariantLabels(updates.variantLabels, db);
  if (Array.isArray(updates.variantUpdates)) {
    await applyVariantUpdates(updates, currentContentTypeId, db);
  }
  if (updates.purchase !== undefined) await applyPurchaseUpdate(id, updates.purchase, db);
  if (updates.subscription !== undefined) {
    await applySubscriptionUpdate(id, updates.subscription, db);
  }
  if (updates.socialMedia !== undefined) await applySocialMediaUpdate(id, updates.socialMedia, db);

  if (updates.creators !== undefined && (updates.creatorMode || 'overwrite') === 'overwrite') {
    await syncCreators(id, updates.creators, db);
  }
  // クレジットの上書きの後に入れ直す（先に入れると上書きで消える）
  const touchesCredits =
    updates.creators !== undefined ||
    updates.purchase !== undefined ||
    updates.subscription !== undefined ||
    updates.socialMedia !== undefined;
  if (touchesCredits) await ensureMainAuthorCredited(id, db);
  if (updates.tags !== undefined && (updates.tagMode || 'overwrite') === 'overwrite') {
    await syncTags(id, updates.tags, db);
  }
}
