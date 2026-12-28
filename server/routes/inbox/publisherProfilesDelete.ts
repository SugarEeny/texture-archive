import type { Router } from 'express';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { logger } from '../../helpers/logger';
import { removePublisherProfileImageDir } from '../../helpers/inbox/publisherProfiles/publisherProfileStore';
import type { CollectedDeleteResult } from '../../helpers/inbox/collectedDeleteTypes';
import { parseCollectedId } from './collectedDto';
import { parseIdsBody } from './collectedDelete';

/**
 * パブリッシャーのプロフィール（`CollectedPublisherProfile`、§21）を消す2本の口。
 *
 * 認可はルータ先頭の `createRequireAdmin()`（`index.ts`）で既に閉じており、スコープ表
 * （`apiScopeRules/inboxRules.ts`）でも `admin` に寄せてある（拡張のキーで受け皿を空にさせない）。
 *
 * ## 手順は「行を読む → DB を消す → 画像ディレクトリを消す」の3段で固定する
 *
 * 画像の置き場は行ごとのディレクトリ（platformId + publisherExternalId）なので、鍵は
 * DB を消す前に読んでおく。**DB を先に消すのは、片付けが失敗したときの壊れ方を選んでいる**
 * —— DB は一覧の唯一の真実なので、行が残って画像だけ無い状態より、画像だけ残る方がまし。
 * この画像は片付けに失敗しても孤児としてストレージ掃除で回収できるので、500 にせず警告ログだけにする。
 * 片付けは `Promise.allSettled` + `logger.warn` にとどめ、500 にはしない
 * （`routes/platforms.ts` の削除と同じ流儀）。
 *
 * 消すのは受け皿の行だけ。`Publisher` 本体・アイコン・読み・`CollectedSitePublisher`
 * （覚えた対応）は人が確定したマスタ側の情報なので残す。
 */
export function registerPublisherProfilesDeleteRoutes(
  router: Router,
  db: PrismaClient,
  dataDir: string
) {
  router.delete(
    '/inbox/publisher-profiles/:id',
    asyncHandler(async (req, res) => {
      const id = parseCollectedId(req.params.id);
      if (id === null) throw new HttpError(404, 'プロフィールが見つかりません');

      const row = await db.collectedPublisherProfile.findUnique({
        where: { id },
        select: { platformId: true, publisherExternalId: true }
      });
      if (!row) throw new HttpError(404, 'プロフィールが見つかりません');

      await db.collectedPublisherProfile.delete({ where: { id } });
      await cleanupImageDirs(dataDir, [row]);

      res.json({ deleted: 1 } satisfies CollectedDeleteResult);
    })
  );

  router.post(
    '/inbox/publisher-profiles/batch-delete',
    asyncHandler(async (req, res) => {
      const ids = parseIdsBody(req.body);

      // 無い id は黙って無視する（冪等）。deleted は実際に消えた行数
      const rows = await db.collectedPublisherProfile.findMany({
        where: { id: { in: ids } },
        select: { id: true, platformId: true, publisherExternalId: true }
      });
      if (rows.length > 0) {
        await db.collectedPublisherProfile.deleteMany({
          where: { id: { in: rows.map((r) => r.id) } }
        });
        await cleanupImageDirs(dataDir, rows);
      }

      res.json({ deleted: rows.length } satisfies CollectedDeleteResult);
    })
  );
}

/** DB は消し済みなので、片付けの失敗で 500 にしない（警告だけ残す） */
async function cleanupImageDirs(
  dataDir: string,
  rows: Array<{ platformId: number; publisherExternalId: string }>
) {
  const results = await Promise.allSettled(
    rows.map((r) => removePublisherProfileImageDir(dataDir, r.platformId, r.publisherExternalId))
  );
  results.forEach((r, i) => {
    if (r.status === 'rejected') {
      logger.warn('publisherProfilesDelete', 'Failed to clean up inbox images', {
        platformId: rows[i].platformId,
        publisherExternalId: rows[i].publisherExternalId,
        error: String(r.reason)
      });
    }
  });
}
