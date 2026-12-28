import path from 'node:path';
import type { PrismaClient, Prisma } from '../prismaClient';
import { toAbsoluteContentPath } from '../storage/contentStorage';
import { findArticleFile } from './articleFile';
import { articleFormatOf } from './articleFormat';
import { readArticleBodyFile } from './articleBodyFile';
import { updateArticleBody } from './articleVariantService';

/**
 * 記事の本文の参照を書き換える 3 か所（pending の解決 / 作り直しの追従 / 採録の参照の解決）が
 * 「本文の 1 件」を同じ形で扱うための口。記事は Content + .md で、保存先の読み書きはここに閉じ込め、
 * 呼び出し側は read / update だけを見る。
 *
 * 記事の家族 = contentTypeId='article' で `id = 本体` または `parentContentId = 本体`。
 * deletedAt では絞らない（ゴミ箱から戻した時に参照がずれないようにする）。
 * **短い形 `ta:page/N` は、子の記事でも家族の本体を指す**ので shortRefContentId は常に本体の id。
 * .md が無い行・md 以外の行は source にしない。
 */
export interface ArticleBodySource {
  /** ログ用 */
  id: number;
  /** 短い形（ta:page/N）が指す作品（家族の本体） */
  shortRefContentId: number;
  collectedId: number | null;
  /** 取得した時点の本文 */
  read(): Promise<string>;
  /** 読む→変換→変わった時だけ書く。人の編集を上書きしない。書いたら true */
  update(transform: (body: string) => string): Promise<boolean>;
}

const FILE_ROW_SELECT = {
  id: true,
  parentContentId: true,
  path: true,
  articleCollectedId: true,
  contentFiles: { select: { fileIndex: true, fileName: true }, orderBy: { fileIndex: 'asc' } }
} satisfies Prisma.ContentSelect;

type FileRow = Prisma.ContentGetPayload<{ select: typeof FILE_ROW_SELECT }>;

/** 家族の本体 id（contentId が子ならその親） */
export async function resolveFamilyMainId(db: PrismaClient, contentId: number): Promise<number> {
  const row = await db.content.findUnique({
    where: { id: contentId },
    select: { parentContentId: true }
  });
  return row?.parentContentId ?? contentId;
}

const familyWhere = (mainId: number): Prisma.ContentWhereInput => ({
  contentTypeId: 'article',
  OR: [{ id: mainId }, { parentContentId: mainId }]
});

/** 作り直しの追従の候補の数（候補が無ければスナップショットを取らない判定に使う）。.md は読まず家族の行数だけ数える */
export async function countRebuildCandidateSources(
  db: PrismaClient,
  contentId: number
): Promise<number> {
  return db.content.count({ where: familyWhere(await resolveFamilyMainId(db, contentId)) });
}

/** md の本文ファイルの絶対パス。md でない・無ければ null */
function mdFilePath(dataDir: string, row: FileRow): string | null {
  const file = findArticleFile(row.contentFiles);
  if (!row.path || !file?.fileName || articleFormatOf(file.fileName) !== 'md') return null;
  return path.join(toAbsoluteContentPath(dataDir, row.path), file.fileName);
}

function toSource(
  db: PrismaClient,
  dataDir: string,
  row: FileRow,
  filePath: string,
  cached: string | null
): ArticleBodySource {
  return {
    id: row.id,
    shortRefContentId: row.parentContentId ?? row.id,
    collectedId: row.articleCollectedId,
    read: async () => cached ?? (await readArticleBodyFile(filePath)) ?? '',
    // ロック（withArticleLock）の中で読み直して書く。同時の保存とも取りこぼさない
    update: (transform) => updateArticleBody(db, dataDir, row.id, transform)
  };
}

async function sourcesOf(
  db: PrismaClient,
  dataDir: string,
  where: Prisma.ContentWhereInput,
  mark?: string
): Promise<ArticleBodySource[]> {
  const rows = await db.content.findMany({
    where,
    select: FILE_ROW_SELECT,
    orderBy: { id: 'asc' }
  });
  const out: ArticleBodySource[] = [];
  for (const row of rows) {
    const filePath = mdFilePath(dataDir, row);
    if (!filePath) continue;
    if (mark === undefined) {
      out.push(toSource(db, dataDir, row, filePath, null));
      continue;
    }
    const body = await readArticleBodyFile(filePath);
    if (body !== null && body.includes(mark)) out.push(toSource(db, dataDir, row, filePath, body));
  }
  return out;
}

/** 本体の家族の .md のうち、本文に印（例: `ta:pending/`）を含むもの */
export async function listSourcesContaining(
  db: PrismaClient,
  dataDir: string,
  mainId: number,
  mark: string
): Promise<ArticleBodySource[]> {
  return sourcesOf(db, dataDir, familyWhere(mainId), mark);
}

/**
 * 作り直しの追従の候補: 家族の .md 全部（本文の検索はしない。参照は家族の中でしか解決しないので、
 * 家族の外は読まない）。contentId が子なら親を本体とする
 */
export async function listRebuildCandidateSources(
  db: PrismaClient,
  dataDir: string,
  contentId: number
): Promise<ArticleBodySource[]> {
  const mainId = await resolveFamilyMainId(db, contentId);
  return sourcesOf(db, dataDir, familyWhere(mainId));
}

/** この採録から作られた記事 */
export async function listSourcesByCollected(
  db: PrismaClient,
  dataDir: string,
  collectedId: number
): Promise<ArticleBodySource[]> {
  return sourcesOf(db, dataDir, { contentTypeId: 'article', articleCollectedId: collectedId });
}
