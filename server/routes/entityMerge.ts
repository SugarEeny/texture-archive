import { Router } from 'express';
import type { PrismaClient } from '../helpers/prismaClient';
import { asyncHandler } from '../helpers/asyncHandler';
import { applyMerge } from '../helpers/entityMerge/applyMerge';
import { previewMerge } from '../helpers/entityMerge/previewMerge';
import type { EntityMergeKind } from '../helpers/entityMerge/types';
import { prepareMergedImageCleanup } from '../helpers/entityMerge/mergedImageCleanup';
import { linkAndReflectAccounts } from '../helpers/inbox/accounts/linkAccounts';
import { parseEntityMergeBody } from './entityMergeDto';

/** URL の複数形セグメント ↔ 内部の種別。4種とも URL が違うだけで処理は同じため配列で回す */
const KINDS: ReadonlyArray<{ segment: string; kind: EntityMergeKind }> = [
  { segment: 'creators', kind: 'creator' },
  { segment: 'publishers', kind: 'publisher' },
  { segment: 'series', kind: 'series' },
  { segment: 'platforms', kind: 'platform' }
];

/**
 * クリエイター・出版社（サークル）・シリーズ・プラットフォームの統合の下見・実行 API。
 *
 * `POST /:segment/merge/preview` は書き込まない下見、`POST /:segment/merge` が実行。
 * 検証（400 自分自身・未知キー → 404 未存在 → 409 衝突）と件数・名前の算出は
 * `previewMerge`（下見と実行で共有）が一手に持つため、ここは薄い配線だけを行う
 * （前例: `server/routes/tags/remap.ts`）。
 *
 * **`server/index.ts` で creators/publishers/series/platforms の各ルータより前にマウントすること**
 * — `/:segment/merge` は POST 専用で、既存ルータに衝突する POST `/:segment/:id` は
 * 無い（PUT/DELETE のみ）ため実害は無いが、`apiScopeRules.ts` 側は総称ルールが
 * `${N}`（数値）までしか見ないため、`merge` という非数値パスは専用ルールで
 * 先に捕まえないと fail-closed で 403 になる（`/tags/remap` と同じ理由）。
 */
export function createEntityMergeRouter(db: PrismaClient, dataDir: string) {
  const router = Router();

  for (const { segment, kind } of KINDS) {
    router.post(
      `/${segment}/merge/preview`,
      asyncHandler(async (req, res) => {
        const body = parseEntityMergeBody(req.body);
        res.json(await previewMerge(db, kind, body));
      })
    );

    router.post(
      `/${segment}/merge`,
      asyncHandler(async (req, res) => {
        const body = parseEntityMergeBody(req.body);
        const cleanupImages = await prepareMergedImageCleanup(
          db,
          dataDir,
          kind,
          body.fromId,
          body.toId
        );
        const result = await applyMerge(db, kind, body);
        await cleanupImages();
        // 2 人に分かれていて対応を付けられなかった別のサイトのアカウントに、残った人の対応を広げる
        if (kind === 'creator') await linkAndReflectAccounts(db, dataDir);
        res.json(result);
      })
    );
  }

  return router;
}
