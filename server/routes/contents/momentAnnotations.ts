import { Router } from 'express';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { assignmentVisibleWhere } from '../../helpers/tagScope';
import { requireScope } from '../../middleware/accessScope';
import { syncAnnotationTags } from '../../helpers/syncAssignments';

type TagInput = { id?: number | null; name?: string };

function validateScore(score: unknown): number | null {
  if (score === null || score === undefined) return null;
  if (typeof score !== 'number' || !Number.isInteger(score) || score < 0 || score > 5) {
    throw new HttpError(400, 'score は 0〜5 の整数または null で指定してください');
  }
  return score;
}

// video / audio / voice は positionMs（再生位置）、novel は文字オフセットを entryIndex として使う
const ANNOTATABLE_CONTENT_TYPES = ['video', 'audio', 'voice', 'novel'];

async function findLiveContent(id: number, db: PrismaClient) {
  const content = await db.content.findUnique({
    where: { id },
    select: {
      id: true,
      deletedAt: true,
      contentTypeId: true,
      contentFiles: { select: { fileIndex: true, fileName: true } }
    }
  });
  if (!content || content.deletedAt) throw new HttpError(404, 'Content not found');
  return content;
}

async function getAnnotatableContent(id: number, db: PrismaClient) {
  const content = await findLiveContent(id, db);
  if (!ANNOTATABLE_CONTENT_TYPES.includes(content.contentTypeId)) {
    throw new HttpError(400, 'このエンドポイントは動画/音声/小説の作品専用です');
  }
  return content;
}

/** ContentFile.fileName をファイルアンカーとして返す（リマップ時の突合キー）。 */
function resolveFilePath(
  contentFiles: { fileIndex: number; fileName: string | null }[],
  fileIndex: number
): string | null {
  return contentFiles.find((f) => f.fileIndex === fileIndex)?.fileName ?? null;
}

/** 動画/音声/小説コンテンツのモーメント単位注釈（評価・タグ）。
 *  ContentAnnotation テーブルの (contentId, fileIndex, entryIndex=positionMs) で管理。 */
export function createContentsMomentAnnotationsRouter(db: PrismaClient) {
  const router = Router();

  router.get(
    '/contents/:id/moment-annotations',
    asyncHandler(async (req, res) => {
      const id = parseInt(req.params.id as string, 10);
      if (Number.isNaN(id)) throw new HttpError(400, 'Invalid id');

      // 対象外の種別は 400 でなく空で返す。ビューアーは種別が分かる前に先読みする（viewerPrefetch）ので、
      // 400 だと漫画を開くたびにコンソールへエラーが出る。書き込み（PUT）は従来どおり 400 で拒む
      const content = await findLiveContent(id, db);
      if (!ANNOTATABLE_CONTENT_TYPES.includes(content.contentTypeId)) {
        res.json([]);
        return;
      }

      const annotations = await db.contentAnnotation.findMany({
        where: { contentId: id },
        // R18 タグを見られない人には注釈のタグも返さない
        include: {
          tags: { where: assignmentVisibleWhere(requireScope(req)), include: { tag: true } }
        }
      });

      res.json(
        annotations.map((ann) => ({
          fileIndex: ann.fileIndex,
          positionMs: ann.entryIndex,
          score: ann.score,
          tags: ann.tags.map((t) => ({ id: t.tag.id, title: t.tag.title }))
        }))
      );
    })
  );

  router.put(
    '/contents/:id/moment-annotations/:fileIndex/:positionMs',
    asyncHandler(async (req, res) => {
      const id = parseInt(req.params.id as string, 10);
      if (Number.isNaN(id)) throw new HttpError(400, 'Invalid id');

      const fileIndex = parseInt(req.params.fileIndex as string, 10);
      if (Number.isNaN(fileIndex) || fileIndex < 0) throw new HttpError(400, 'Invalid fileIndex');

      // 'file' は曲単体（ファイル単位）の注釈。entryIndex=null で持つ
      const rawKey = req.params.positionMs as string;
      let positionMs: number | null = null;
      if (rawKey !== 'file') {
        positionMs = /^\d+$/.test(rawKey) ? parseInt(rawKey, 10) : NaN;
        if (Number.isNaN(positionMs)) throw new HttpError(400, 'Invalid positionMs');
      }

      const { score: rawScore, tags: rawTags } = req.body ?? {};
      const score = validateScore(rawScore);
      const tags: TagInput[] = Array.isArray(rawTags) ? rawTags : [];

      const content = await getAnnotatableContent(id, db);

      const isEmpty = score === null && tags.length === 0;

      // SQLite は NULL の unique 制約を「別値」として扱うため手動 upsert
      const existing = await db.contentAnnotation.findFirst({
        where: { contentId: id, fileIndex, entryIndex: positionMs }
      });

      if (isEmpty) {
        if (existing) await db.contentAnnotation.delete({ where: { id: existing.id } });
        res.json({ fileIndex, positionMs, score: null, tags: [] });
        return;
      }

      // ファイルアンカー（削除/再構成後のリマップ突合キー）
      const filePath = resolveFilePath(content.contentFiles, fileIndex);

      let ann;
      if (existing) {
        ann = await db.contentAnnotation.update({
          where: { id: existing.id },
          data: { score, filePath }
        });
      } else {
        ann = await db.contentAnnotation.create({
          data: { contentId: id, fileIndex, entryIndex: positionMs, score, filePath }
        });
      }

      await syncAnnotationTags(ann.id, tags, db);

      const updatedTags = await db.contentAnnotationTag.findMany({
        where: { annotationId: ann.id },
        include: { tag: true }
      });

      res.json({
        fileIndex: ann.fileIndex,
        positionMs: ann.entryIndex,
        score: ann.score,
        tags: updatedTags.map((t) => ({ id: t.tag.id, title: t.tag.title }))
      });
    })
  );

  return router;
}
