// 記事の書き込みサービス。記事 1 件 = Content（contentTypeId='article'）+ ContentFile 1 行
// （fileIndex 0・fileName ARTICLE_FILE_NAME）+ ディスクの .md。本体にも子（バリアント）にもなる。
// メタと一覧は既存の作品 API が担い、ここは本文の保存と子の作成だけを持つ。
// 書くのは withArticleLock(contentId, …) の中。日付の文字列の解釈はルートの役目で、ここは Date で受ける。
import path from 'node:path';
import fs from 'node:fs/promises';
import type { Prisma, PrismaClient } from '../prismaClient';
import { HttpError } from '../HttpError';
import { buildContentPath, toAbsoluteContentPath, toDataRelativePath } from '../storage';
import { ARTICLE_FILE_NAME, findArticleFile } from './articleFile';
import { articleFormatOf } from './articleFormat';
import { readArticleBodyFile, withArticleLock, writeArticleBodyFile } from './articleBodyFile';

const ARTICLE_TYPE = 'article';

const ARTICLE_SELECT = {
  id: true,
  path: true,
  contentFiles: { select: { fileIndex: true, fileName: true }, orderBy: { fileIndex: 'asc' } }
} satisfies Prisma.ContentSelect;

const emptyToNull = (v: string | null | undefined): string | null =>
  v === null || v === undefined || v === '' ? null : v;

const byteSize = (body: string): bigint => BigInt(Buffer.byteLength(body, 'utf8'));

/** 記事の Content を引く。無い・削除済み・記事でなければ null */
function loadArticleRow(db: PrismaClient, id: number, includeDeleted = false) {
  return db.content.findFirst({
    where: { id, ...(includeDeleted ? {} : { deletedAt: null }), contentTypeId: ARTICLE_TYPE },
    select: ARTICLE_SELECT
  });
}

export interface CreateChildArticleInput {
  body: string;
  label?: string | null;
  url?: string | null;
  releaseDate?: Date | null;
  releasedAt?: Date | null;
  collectedId?: number | null;
}

/**
 * 子の記事を作る。親が無ければ 404、親が子なら 400。
 * processVariantSlot と同じ順序（行 → 自身の id で場所を決める → 書く）。途中で失敗したら行と実体を消す。
 */
export async function createChildArticle(
  db: PrismaClient,
  dataDir: string,
  parentId: number,
  input: CreateChildArticleInput
): Promise<{ id: number }> {
  const parent = await db.content.findFirst({
    where: { id: parentId, deletedAt: null },
    select: { id: true, title: true, parentContentId: true, maturityRatingId: true }
  });
  if (!parent) throw new HttpError(404, 'Parent content not found');
  if (parent.parentContentId !== null) {
    throw new HttpError(400, 'Parent must be a main content');
  }
  const child = await db.content.create({
    data: {
      title: parent.title,
      parentContentId: parent.id,
      label: emptyToNull(input.label),
      contentTypeId: ARTICLE_TYPE,
      maturityRatingId: parent.maturityRatingId,
      url: emptyToNull(input.url),
      releaseDate: input.releaseDate ?? null,
      releasedAt: input.releasedAt ?? null,
      articleCollectedId: input.collectedId ?? null
    },
    select: { id: true }
  });
  let dir: string | null = null;
  try {
    await withArticleLock(child.id, async () => {
      const basePath = await buildContentPath(child.id, dataDir, db);
      dir = basePath;
      await writeArticleBodyFile(path.join(basePath, ARTICLE_FILE_NAME), input.body);
      await db.content.update({
        where: { id: child.id },
        data: {
          path: toDataRelativePath(dataDir, basePath),
          contentFiles: {
            create: {
              fileIndex: 0,
              fileName: ARTICLE_FILE_NAME,
              fileSize: byteSize(input.body),
              length: null
            }
          }
        }
      });
    });
  } catch (err) {
    await db.content.delete({ where: { id: child.id } }).catch(() => undefined);
    if (dir) await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined);
    throw err;
  }
  return { id: child.id };
}

/**
 * 本文を保存する（本体 / 子共通・メタは受けない）。記事でなければ 404、md 以外なら 400。
 * 本文が同じなら書かず updatedAt も動かさない。.md・path・ContentFile が無ければ作る。
 */
export async function saveArticleBody(
  db: PrismaClient,
  dataDir: string,
  id: number,
  body: string
): Promise<void> {
  if (!(await loadArticleRow(db, id))) throw new HttpError(404, 'Article not found');
  await withArticleLock(id, async () => {
    // ロックの中で引き直す（待っている間に他の保存が path や行を作っているため）
    const row = await loadArticleRow(db, id);
    if (!row) throw new HttpError(404, 'Article not found');
    const file = findArticleFile(row.contentFiles);
    if (file && articleFormatOf(file.fileName) !== 'md') {
      throw new HttpError(400, 'Only md articles can be written');
    }
    const fileIndex = file?.fileIndex ?? 0;
    const fileName = file?.fileName ?? ARTICLE_FILE_NAME;
    const basePath = await buildContentPath(id, dataDir, db);
    const filePath = path.join(basePath, fileName);

    const current = await readArticleBodyFile(filePath);
    if (current === body && file && row.path) return;
    if (current !== body) await writeArticleBodyFile(filePath, body);
    await db.content.update({
      where: { id },
      data: { path: row.path ?? toDataRelativePath(dataDir, basePath), updatedAt: new Date() }
    });
    await db.contentFile.upsert({
      where: { contentId_fileIndex: { contentId: id, fileIndex } },
      create: { contentId: id, fileIndex, fileName, fileSize: byteSize(body), length: null },
      update: { fileSize: byteSize(body) }
    });
  });
}

/**
 * ロックの中で 読む → transform → 変わった時だけ書く。書いたかどうかを返す。
 * .md が無い / md でないときは何もしない（finalize の参照書き換えが使う）。
 */
export async function updateArticleBody(
  db: PrismaClient,
  dataDir: string,
  id: number,
  transform: (body: string) => string
): Promise<boolean> {
  return withArticleLock(id, async () => {
    // ゴミ箱の記事も書き換える（戻した時に参照がずれないようにする）
    const row = await loadArticleRow(db, id, true);
    if (!row?.path) return false;
    const file = findArticleFile(row.contentFiles);
    if (!file?.fileName || articleFormatOf(file.fileName) !== 'md') return false;
    const filePath = path.join(toAbsoluteContentPath(dataDir, row.path), file.fileName);
    const current = await readArticleBodyFile(filePath);
    if (current === null) return false;
    const next = transform(current);
    if (next === current) return false;
    await writeArticleBodyFile(filePath, next);
    await db.contentFile.update({
      where: { contentId_fileIndex: { contentId: id, fileIndex: file.fileIndex } },
      data: { fileSize: byteSize(next) }
    });
    await db.content.update({ where: { id }, data: { updatedAt: new Date() } });
    return true;
  });
}
