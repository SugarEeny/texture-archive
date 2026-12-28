import { Router } from 'express';
import { z } from 'zod';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { requireUserId } from '../../helpers/requestUser';
import { requireScope } from '../../middleware/accessScope';
import { isContentVisible } from '../../helpers/contentScope';
import { touchAccessedAt } from '../../helpers/touchAccessedAt';
import { DWELL_BUCKET_COUNT } from '../../helpers/stats/dwellBuckets';

/**
 * 閲覧セッションの記録。ビューアーが開始時に POST し、30秒ごとのハートビートで PATCH する。
 *
 * `writeGuard.ts` の `USER_WRITABLE` に両方のパスを載せてある（自分の閲覧の記録なので
 * 進捗・ブックマークと同じ個人状態の扱い）。載せ忘れると role=user の閲覧が一切記録されない。
 */

/** ハートビート間隔（30秒）に対して十分な余裕を見た上限。壊れた値で「1日36時間閲覧」を作らせない */
const MAX_DELTA_MS = 10 * 60 * 1000;
/** 1ハートビートで積める消費量の上限（ページ or 文字）。長文小説の1ページでも十分に収まる */
const MAX_UNIT_DELTA = 100_000;
/** この秒数以内に同じ作品・ファイルで開き直したら同一セッションとみなす（StrictMode の二重マウント対策） */
const SESSION_REUSE_WINDOW_MS = 10_000;

const startSchema = z.object({
  contentId: z.number().int().positive(),
  fileIndex: z.number().int().min(0).default(0),
  unitKind: z.enum(['page', 'char', 'ms']),
  startPos: z.number().int().min(0).optional()
});

const beatSchema = z.object({
  activeMsDelta: z.number().int().min(0).max(MAX_DELTA_MS).optional(),
  contentMsDelta: z.number().int().min(0).max(MAX_DELTA_MS).optional(),
  unitDeltas: z
    .array(z.number().int().min(0).max(MAX_UNIT_DELTA))
    .length(DWELL_BUCKET_COUNT)
    .optional(),
  endPos: z.number().int().min(0).optional(),
  /** 離脱の合図。サーバ側の扱いは通常のハートビートと同じ（endedAt が最終時刻になる） */
  final: z.boolean().optional()
});

export function createStatsSessionRouter(db: PrismaClient) {
  const router = Router();

  router.post(
    '/stats/session',
    asyncHandler(async (req, res) => {
      const parsed = startSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        throw new HttpError(400, 'Invalid session payload', { issues: parsed.error.issues });
      }
      const { contentId, fileIndex, unitKind, startPos } = parsed.data;
      const userId = requireUserId(req);
      const scope = requireScope(req);

      const content = await db.content.findUnique({
        where: { id: contentId },
        select: {
          id: true,
          title: true,
          contentTypeId: true,
          maturityRatingId: true,
          parentContentId: true,
          deletedAt: true
        }
      });
      // 不可視・削除済みは 403 ではなく 404。403 だと「その id の作品は存在する」が漏れる
      if (!content || content.deletedAt || !isContentVisible(scope, content.maturityRatingId)) {
        throw new HttpError(404, 'Content not found');
      }

      // StrictMode の mount→cleanup→mount で POST が2回飛ぶ。開発サーバを常用するので
      // 水増しが本番データに残り、後から区別できない
      const recent = await db.viewSession.findFirst({
        where: {
          userId,
          contentId,
          fileIndex,
          endedAt: { gte: new Date(Date.now() - SESSION_REUSE_WINDOW_MS) }
        },
        orderBy: { id: 'desc' },
        select: { id: true }
      });
      if (recent) {
        res.status(201).json({ sessionId: recent.id });
        return;
      }

      const now = new Date();
      const [session] = await Promise.all([
        db.viewSession.create({
          data: {
            userId,
            contentId,
            // 作品を物理削除しても統計が読めるよう、表示と視聴制限の判定に要る値を退避する
            contentTypeId: content.contentTypeId,
            titleSnapshot: content.title,
            maturityRatingSnapshot: content.maturityRatingId,
            // バリアントを開いても作品行は本体へ集約する（一覧は parentContentId: null で絞るため）
            rootContentId: content.parentContentId ?? content.id,
            fileIndex,
            startedAt: now,
            endedAt: now,
            activeMs: 0,
            // increment は null に対して効かないので、使う種別では 0 で開けておく
            contentMs: unitKind === 'ms' ? 0 : null,
            unitKind,
            startPos: startPos ?? null,
            endPos: startPos ?? null
          },
          select: { id: true }
        }),
        touchAccessedAt(db, contentId)
      ]);

      res.status(201).json({ sessionId: session.id });
    })
  );

  router.patch(
    '/stats/session/:id',
    asyncHandler(async (req, res) => {
      const id = parseInt(req.params.id as string, 10);
      if (Number.isNaN(id)) throw new HttpError(400, 'Invalid id');
      const parsed = beatSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        throw new HttpError(400, 'Invalid heartbeat payload', { issues: parsed.error.issues });
      }
      const userId = requireUserId(req);
      const { activeMsDelta, contentMsDelta, unitDeltas, endPos } = parsed.data;

      const units = unitDeltas ?? [];
      // 所有者チェックと更新を1クエリに畳む。ここは「30秒ごと × 開いているビューアー数 ×
      // ユーザー数」で叩かれる最高頻度の書き込み経路で、better-sqlite3 は同期実行なので
      // クエリ1本ぶんがそのままイベントループの占有時間になる。
      // 他人のセッションは更新されず count 0 になるので、存在を漏らさない 404 も保てる
      const updated = await db.viewSession.updateMany({
        where: { id, userId },
        data: {
          endedAt: new Date(),
          ...(activeMsDelta ? { activeMs: { increment: activeMsDelta } } : {}),
          ...(contentMsDelta ? { contentMs: { increment: contentMsDelta } } : {}),
          ...(units[0] ? { unitB0: { increment: units[0] } } : {}),
          ...(units[1] ? { unitB1: { increment: units[1] } } : {}),
          ...(units[2] ? { unitB2: { increment: units[2] } } : {}),
          ...(units[3] ? { unitB3: { increment: units[3] } } : {}),
          ...(units[4] ? { unitB4: { increment: units[4] } } : {}),
          ...(endPos !== undefined ? { endPos } : {})
        }
      });
      if (updated.count === 0) throw new HttpError(404, 'Session not found');

      res.status(204).end();
    })
  );

  return router;
}
