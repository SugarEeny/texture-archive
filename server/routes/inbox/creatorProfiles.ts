import type { Router } from 'express';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { creatorProfileEnvelopeSchema } from '../../helpers/inbox/creatorProfiles/creatorProfilesSchema';
import { saveCreatorProfile } from '../../helpers/inbox/creatorProfiles/saveCreatorProfile';

/**
 * クリエイターのプロフィール（`docs/inbox-extension.md` §20）。
 *
 * - `POST /inbox/creator-profiles`（`inbox:write`）: 拡張がクリエイター 1 人ぶんのプロフィール
 *   （説明・外部リンク・アイコン・カバー）を投函する。受け皿（CollectedCreatorProfile）へ冪等に溜め、
 *   支払先 → クリエイターの対応が分かれば Creator へ反映する（画像は空のときだけ・リンクは増えた分だけ）。
 *   反映の失敗は応答の `reflection` で知らせ、投函自体は 200 で成功させる。
 *   画像を運ぶので、この口だけ JSON 本文の上限が 6 MiB
 *   （`jsonBodyParsers.ts` の `/api/inbox/creator-profiles` 用パーサ。他の `/api/inbox` は 3 MiB のまま）。
 */
export function registerCreatorProfileRoutes(router: Router, db: PrismaClient, dataDir: string) {
  router.post(
    '/inbox/creator-profiles',
    asyncHandler(async (req, res) => {
      const parsed = creatorProfileEnvelopeSchema.safeParse(req.body);
      if (!parsed.success) {
        // 採録・決済・プランと同じく issues をそのまま返す（送り主は拡張で、どの項目がなぜ弾かれたかが要る）
        throw new HttpError(400, 'プロフィールの形式が正しくありません', {
          issues: parsed.error.issues
        });
      }
      res.json(await saveCreatorProfile(db, dataDir, parsed.data));
    })
  );
}
