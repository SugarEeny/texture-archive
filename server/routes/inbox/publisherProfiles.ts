import type { Router } from 'express';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { publisherProfileEnvelopeSchema } from '../../helpers/inbox/publisherProfiles/publisherProfilesSchema';
import { savePublisherProfile } from '../../helpers/inbox/publisherProfiles/savePublisherProfile';

/**
 * パブリッシャー（サークル）のプロフィール（`docs/inbox-extension.md` §21）。
 *
 * - `POST /inbox/publisher-profiles`（`inbox:write`）: 拡張がパブリッシャー 1 件ぶんのプロフィール
 *   （名前・読み・アイコン）を投函する。受け皿（CollectedPublisherProfile）へ冪等に溜め、
 *   サイト上の ID → Publisher の対応が分かれば Publisher へ反映する（アイコンも読みも空のときだけ）。
 *   Publisher は作らない。反映の失敗は応答の `reflection` で知らせ、投函自体は 200 で成功させる。
 *   本文の上限は他の `/api/inbox` と共通の 3 MiB。
 */
export function registerPublisherProfileRoutes(router: Router, db: PrismaClient, dataDir: string) {
  router.post(
    '/inbox/publisher-profiles',
    asyncHandler(async (req, res) => {
      const parsed = publisherProfileEnvelopeSchema.safeParse(req.body);
      if (!parsed.success) {
        // 他の投函口と同じく issues をそのまま返す（送り主は拡張で、どの項目がなぜ弾かれたかが要る）
        throw new HttpError(400, 'プロフィールの形式が正しくありません', {
          issues: parsed.error.issues
        });
      }
      res.json(await savePublisherProfile(db, dataDir, parsed.data));
    })
  );
}
