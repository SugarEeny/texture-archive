import { logger } from '../logger';
import { findPlatformByName } from '../platformLookup';
import type { PlatformType } from '../platformUtils';
import { Prisma, type PrismaClient } from '../prismaClient';
import { domainCandidates, extractHostname } from '../urlDomain';

export interface EnsureInboxPlatformInput {
  name: string;
  /** 採録なら封筒の url。ドメイン照合に使う（プロフィールの作者リンクなどは渡さない） */
  url?: string | null;
  /** 封筒の種類からの推定。拡張が種別を送らないとき、仮登録で作る種別に使う */
  type: 'purchase' | 'subscription';
  /**
   * 拡張が封筒で申告した種別（`platformType`）。サイトごとに固定の値で、推定より信頼できる。
   * 仮登録で作るときはこれを優先し、既存の**仮登録**の行の種別が違えばこれに直す。
   * 確認済みの行は人が決めた種別なので変えず、食い違いを警告するだけ。無ければ何もしない
   */
  declaredType?: PlatformType;
}

export interface EnsureInboxPlatformResult {
  id: number;
  provisional: boolean;
  /** この呼び出しで仮登録の行を作った */
  created: boolean;
}

const SELECT = { id: true, provisional: true } as const;

/**
 * 既存の行に当たったとき、拡張の申告した種別との食い違いを直す（申告が無ければ何もしない）。
 * 仮登録の種別はサーバーの推定にすぎないので申告に合わせ、確認済みの行は変えない。
 */
async function reconcileType(
  db: PrismaClient,
  found: { id: number; provisional: boolean },
  declared: PlatformType | undefined,
  name: string
): Promise<void> {
  if (declared === undefined) return;
  const row = await db.platform.findUnique({ where: { id: found.id }, select: { type: true } });
  if (!row || row.type === declared) return;
  if (found.provisional) {
    await db.platform.update({ where: { id: found.id }, data: { type: declared } });
    logger.info(
      'inbox',
      'Updated the provisional platform type to the one declared by the extension',
      {
        name,
        platformId: found.id,
        from: row.type,
        to: declared
      }
    );
    return;
  }
  logger.warn(
    'inbox',
    'Confirmed platform type differs from the one declared by the extension (kept as is)',
    {
      name,
      platformId: found.id,
      type: row.type,
      declared
    }
  );
}

/**
 * 投函（ブラウザ拡張）専用のプラットフォーム解決。未登録なら「仮登録」の行を作って受ける。
 * 人の操作・参照用は `resolvePlatformId`（作らず 400）。`$transaction` の外で呼ぶこと
 * （競合時の引き直しが tx 内の失敗で巻き込まれないように）。
 *
 * 解決の順:
 * 1. `findPlatformByName`（name → `sourceName` → 別名 `PlatformAlias` の順）で一致する行。`sourceName` は仮登録のときに拡張から受けた名前で、
 *    人が name を直しても拡張は古い名前を送り続けるため、それでも同じ行へ寄せる。別名は統合で消えた側の名前。
 * 2. url のホスト名を `PlatformDomain` と照合（完全一致 → 親ドメインの順。entityLinks と同じ規則）。
 * 3. どれも無ければ `provisional: true` で作る。
 *
 * **PlatformDomain は自動登録しない**: domain はグローバル一意なので、仮の行が先に取ると
 * 正しい行への登録が 409 になる。CreatorLink のアイコンが黙って仮の行へ寄る。
 * CDN・短縮 URL のホストを取ってしまうこともある。ドメインは人が仮登録を確認するときに足す。
 */
export async function ensureInboxPlatform(
  db: PrismaClient,
  input: EnsureInboxPlatformInput
): Promise<EnsureInboxPlatformResult> {
  const name = input.name.normalize('NFC');
  const hostname = input.url ? extractHostname(input.url) : null;

  const known = await findPlatformByName(db, name);
  if (known) {
    await reconcileType(db, known, input.declaredType, name);
    return { ...known, created: false };
  }

  if (hostname) {
    const candidates = domainCandidates(hostname);
    const rows = await db.platformDomain.findMany({
      where: { domain: { in: candidates } },
      select: { domain: true, platform: { select: SELECT } }
    });
    for (const candidate of candidates) {
      const hit = rows.find((r) => r.domain === candidate);
      if (hit) {
        logger.info('inbox', 'Matched an unregistered name to an existing platform by domain', {
          name,
          hostname,
          platformId: hit.platform.id
        });
        await reconcileType(db, hit.platform, input.declaredType, name);
        return { ...hit.platform, created: false };
      }
    }
  }

  try {
    const created = await db.platform.create({
      data: { name, sourceName: name, type: input.declaredType ?? input.type, provisional: true },
      select: SELECT
    });
    logger.info('inbox', 'Registered a provisional platform', {
      name,
      hostname,
      platformId: created.id
    });
    return { ...created, created: true };
  } catch (e) {
    if (!(e instanceof Prisma.PrismaClientKnownRequestError) || e.code !== 'P2002') throw e;
    // 同時投函に先を越された。勝った行を返す
    const won = await findPlatformByName(db, name);
    if (!won) throw e;
    await reconcileType(db, won, input.declaredType, name);
    return { ...won, created: false };
  }
}
