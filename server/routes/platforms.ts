import { Router } from 'express';
import { rawImageBody } from '../helpers/rawImageBody';
import { Prisma } from '../helpers/prismaClient';
import type { PrismaClient } from '../helpers/prismaClient';
import { normalizeDomainInput } from '../helpers/urlDomain';
import { saveEntityIcon } from '../helpers/entityIcon';
import { createEntityIconCleanup } from '../helpers/entityIcon/cleanupEntityIcons';
import { asyncHandler } from '../helpers/asyncHandler';
import { HttpError } from '../helpers/HttpError';
import { assertPlatformNameNotAliased, parsePlatformAliases } from '../helpers/entityAliases';
import { logger } from '../helpers/logger';
import { mapPrismaError } from '../helpers/prismaErrorHandler';
import { BILLING_PERIODS, isBillingPeriod } from '../helpers/subscriptionContracts/billingPeriod';
import { removeProfileImageDir } from '../helpers/inbox/creatorProfiles/profileImageStore';
import { removePublisherProfileImageDir } from '../helpers/inbox/publisherProfiles/publisherProfileStore';
import { removePlanImageDir } from '../helpers/inbox/plans/planImageStore';
import { PLATFORM_TYPES, type PlatformType } from '../helpers/platformUtils';

function isValidType(value: unknown): value is PlatformType {
  return PLATFORM_TYPES.includes(value as PlatformType);
}

/**
 * `domains` の入力を保存できる形へ揃える。
 * URL を丸ごと貼られてもホスト名だけを取り出し、正規化後に同じになったものは1つに畳む。
 * @throws HttpError(400) 配列でない / ドメインとして解釈できない要素がある場合
 */
function normalizeDomainList(input: unknown): string[] {
  if (!Array.isArray(input)) {
    throw new HttpError(400, 'domains は文字列の配列です');
  }
  const normalized: string[] = [];
  const seen = new Set<string>();
  for (const raw of input) {
    const domain = typeof raw === 'string' ? normalizeDomainInput(raw) : null;
    if (domain === null) {
      throw new HttpError(400, `ドメインとして解釈できません: ${String(raw)}`);
    }
    if (seen.has(domain)) continue;
    seen.add(domain);
    normalized.push(domain);
  }
  return normalized;
}

/**
 * `domain` はグローバル一意なので、他のプラットフォームが押さえている値は事前に弾く。
 * P2002 を拾うだけでは「どのドメインが衝突したか」を返せず、利用者が直せない。
 * @throws HttpError(409) 他のプラットフォームが既に登録している場合
 */
async function assertDomainsAvailable(
  db: PrismaClient,
  domains: string[],
  selfId: number | null
): Promise<void> {
  if (domains.length === 0) return;
  const conflicts = await db.platformDomain.findMany({
    where: {
      domain: { in: domains },
      ...(selfId !== null ? { platformId: { not: selfId } } : {})
    },
    orderBy: { domain: 'asc' },
    select: { domain: true, platform: { select: { name: true } } }
  });
  if (conflicts.length === 0) return;
  const detail = conflicts.map((c) => `${c.domain}（${c.platform.name}）`).join(' / ');
  throw new HttpError(409, `他のプラットフォームが登録済みのドメインです: ${detail}`, {
    conflictDomains: conflicts.map((c) => c.domain)
  });
}

/** ドメインを全置換する。delete → create の順序に意味があるので直列に実行する */
async function replacePlatformDomains(
  db: PrismaClient,
  platformId: number,
  domains: string[]
): Promise<void> {
  await db.platformDomain.deleteMany({ where: { platformId } });
  if (domains.length === 0) return;
  try {
    await db.platformDomain.createMany({ data: domains.map((domain) => ({ platformId, domain })) });
  } catch (e) {
    // 事前チェックとの間に他リクエストが割り込んだ場合の保険
    mapPrismaError(e, { duplicate: '他のプラットフォームが登録済みのドメインです' });
  }
}

/** 一覧・更新の応答で共通に使う include（ドメインは応答の契約どおり昇順で返す） */
const PLATFORM_INCLUDE = {
  _count: { select: { contents: true } },
  domains: { orderBy: { domain: 'asc' }, select: { domain: true } },
  aliases: { orderBy: { name: 'asc' }, select: { name: true } }
} satisfies Prisma.PlatformInclude;

/** 請求の区切り（省略可。type が subscription 以外でも受けて保存する — 使わないだけ） */
function assertBillingPeriod(value: unknown): void {
  if (value !== undefined && !isBillingPeriod(value)) {
    throw new HttpError(400, `billingPeriod は ${BILLING_PERIODS.join(' / ')} のいずれかです`);
  }
}

/** PUT の aliases を検証する。自分の名前（name も変えるなら新しい名前）と sourceName は現在値から引く */
async function resolveAliasesForUpdate(
  db: PrismaClient,
  id: number,
  name: unknown,
  aliases: unknown
): Promise<string[]> {
  const self = await db.platform.findUnique({
    where: { id },
    select: { name: true, sourceName: true }
  });
  if (!self) throw new HttpError(404, 'プラットフォームが見つかりません');
  const ownName = typeof name === 'string' ? name.trim().normalize('NFC') : self.name;
  return parsePlatformAliases(db, aliases, ownName, { id, sourceName: self.sourceName });
}

export function createPlatformsRouter(db: PrismaClient, dataDir: string) {
  const router = Router();
  const cleanupIcons = createEntityIconCleanup(db, dataDir, 'platforms');

  router.get(
    '/platforms',
    asyncHandler(async (_req, res) => {
      const platforms = await db.platform.findMany({
        orderBy: { name: 'asc' },
        include: PLATFORM_INCLUDE
      });
      res.json(
        platforms.map(({ _count, domains, aliases, ...pf }) => ({
          ...pf,
          domains: domains.map((d) => d.domain),
          aliases: aliases.map((a) => a.name),
          usageCount: _count.contents
        }))
      );
    })
  );

  router.post(
    '/platforms',
    asyncHandler(async (req, res) => {
      const { name, type, domains, iconPath, billingPeriod, aliases } = req.body;
      if (!name) {
        throw new HttpError(400, 'name は必須です');
      }
      if (!isValidType(type)) {
        throw new HttpError(400, 'type は purchase / subscription / social_media のいずれかです');
      }
      assertBillingPeriod(billingPeriod);
      const newDomains = domains === undefined ? [] : normalizeDomainList(domains);
      // プラットフォームを作る前に弾く（作ってからでは中途半端な行が残る）
      const ownName = String(name).trim().normalize('NFC');
      const [, , newAliases] = await Promise.all([
        assertDomainsAvailable(db, newDomains, null),
        assertPlatformNameNotAliased(db, ownName),
        aliases === undefined ? [] : parsePlatformAliases(db, aliases, ownName)
      ]);
      try {
        // ドメインはネストした create で同じトランザクションに載せる
        // （別クエリにすると、衝突したときに空のプラットフォームだけが残る）
        const platform = await db.platform.create({
          data: {
            name,
            type,
            iconPath: iconPath ?? null,
            ...(billingPeriod !== undefined && { billingPeriod }),
            domains: { create: newDomains.map((domain) => ({ domain })) },
            aliases: { create: newAliases.map((a) => ({ name: a })) }
          }
        });
        res.status(201).json({
          ...platform,
          domains: [...newDomains].sort(),
          aliases: [...newAliases].sort(),
          usageCount: 0
        });
      } catch (e) {
        mapPrismaError(e, { duplicate: '同名のプラットフォームが既に存在します' });
      }
    })
  );

  router.put(
    '/platforms/:id',
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      const { name, type, domains, iconPath, billingPeriod, provisional, aliases } = req.body;
      if (type !== undefined && !isValidType(type)) {
        throw new HttpError(400, 'type は purchase / subscription / social_media のいずれかです');
      }
      assertBillingPeriod(billingPeriod);
      // 仮登録は「確認済みにする」方向（false）だけ受ける。人が仮登録へ戻す口は作らない
      if (provisional !== undefined && provisional !== false) {
        throw new HttpError(400, 'provisional は false だけ指定できます');
      }
      // domains 未指定は「現状維持」。空配列（= クリア）と区別するため null を使う
      const newDomains = domains === undefined ? null : normalizeDomainList(domains);
      // aliases 未指定は「現状維持」。名前・sourceName を引くのは指定があるときだけ
      const newAliases =
        aliases === undefined ? null : await resolveAliasesForUpdate(db, id, name, aliases);
      await Promise.all([
        newDomains !== null ? assertDomainsAvailable(db, newDomains, id) : undefined,
        // 自分自身の別名は除く（別名だった名前へ昇格させる更新を通す）
        typeof name === 'string'
          ? assertPlatformNameNotAliased(db, name.trim().normalize('NFC'), id)
          : undefined
      ]);
      // 変更前の iconPath。統合で別 id のディレクトリから引き継いだアイコンを外したときも消せるよう控える
      const before =
        iconPath !== undefined
          ? await db.platform.findUnique({ where: { id }, select: { iconPath: true } })
          : null;
      try {
        const platform = await db.platform.update({
          where: { id },
          data: {
            ...(name !== undefined && { name }),
            ...(type !== undefined && { type }),
            ...(iconPath !== undefined && { iconPath }),
            ...(billingPeriod !== undefined && { billingPeriod }),
            ...(provisional === false && { provisional: false }),
            // 全置換を同じ更新（トランザクション）に載せる
            ...(newAliases !== null && {
              aliases: { deleteMany: {}, create: newAliases.map((a) => ({ name: a })) }
            })
          },
          include: PLATFORM_INCLUDE
        });
        const { _count, domains: current, aliases, ...rest } = platform;
        let domainList = current.map((d) => d.domain);
        if (newDomains !== null) {
          await replacePlatformDomains(db, id, newDomains);
          domainList = [...newDomains].sort();
        }
        // 「アイコンを外す」（null）は値を変えるだけなので掃除する。統合で別 id のディレクトリから
        // 引き継いだアイコンもありうるので、変更前の iconPath も手放した値として渡す
        if (iconPath !== undefined) await cleanupIcons(id, [before?.iconPath ?? null]);
        res.json({
          ...rest,
          domains: domainList,
          aliases: aliases.map((a) => a.name),
          usageCount: _count.contents
        });
      } catch (e) {
        mapPrismaError(e, { notFound: 'プラットフォームが見つかりません' });
      }
    })
  );

  router.post(
    '/platforms/:id/icon',
    rawImageBody(),
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      const platform = await db.platform.findUnique({ where: { id } });
      if (!platform) {
        throw new HttpError(404, 'プラットフォームが見つかりません');
      }
      // 順序が要: 新ファイルを書く → DB を更新する → 古いファイルを消す。
      // 先に古い方を消すと、DB 更新に失敗したとき DB が消えたファイルを指してしまう
      const iconPath = await saveEntityIcon(dataDir, 'platforms', id, req.body as Buffer);
      await db.platform.update({ where: { id }, data: { iconPath } });
      await cleanupIcons(id, [platform.iconPath]);
      res.json({ success: true });
    })
  );

  router.delete(
    '/platforms/:id',
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      const platform = await db.platform.findUnique({
        where: { id },
        include: { _count: { select: { contents: true } } }
      });
      if (!platform) {
        throw new HttpError(404, 'プラットフォームが見つかりません');
      }
      if (platform._count.contents > 0) {
        throw new HttpError(409, '使用中のため削除できません', {
          usageCount: platform._count.contents
        });
      }
      // クリエイター・パブリッシャーのプロフィール（§20 / §21）と届いたプラン（§18）の受け皿は Cascade で消えるが、
      // 支払先ごとの画像のディレクトリは DB の外にあるので、消す前に鍵を読んでおき、削除の後に片付ける
      const [profiles, publisherProfiles, plans] = await Promise.all([
        db.collectedCreatorProfile.findMany({
          where: { platformId: id },
          select: { creatorExternalId: true }
        }),
        db.collectedPublisherProfile.findMany({
          where: { platformId: id },
          select: { publisherExternalId: true }
        }),
        db.collectedPlan.findMany({
          where: { platformId: id },
          select: { creatorExternalId: true },
          distinct: ['creatorExternalId']
        })
      ]);
      await db.platform.delete({ where: { id } });
      // 削除は済んでいるので、片付けの失敗で 500 にしない（残ったディレクトリは無害）
      const cleanups = await Promise.allSettled([
        ...profiles.map((p) => removeProfileImageDir(dataDir, id, p.creatorExternalId)),
        ...publisherProfiles.map((p) =>
          removePublisherProfileImageDir(dataDir, id, p.publisherExternalId)
        ),
        ...plans.map((p) => removePlanImageDir(dataDir, id, p.creatorExternalId)),
        cleanupIcons(id, [platform.iconPath])
      ]);
      for (const r of cleanups) {
        if (r.status === 'rejected') {
          logger.warn('platforms', 'Failed to clean up inbox images', {
            platformId: id,
            error: String(r.reason)
          });
        }
      }
      res.json({ success: true });
    })
  );

  return router;
}
