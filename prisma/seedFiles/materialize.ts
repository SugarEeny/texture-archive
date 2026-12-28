/**
 * 1 作品ぶんの seed ファイルを置き先へ配置し、DB の行を実ファイルから導く。
 *
 * ファイルは最終の配置（buildContentPath）へ直接置き、後段は finalize と同じヘルパー
 * （createContentFiles / persistImageMetas / 指紋）を使う。finalize が作らない
 * manga / cg / image のサムネイルだけ seed 側で 1 ページ目から作る。
 */
import fs from 'node:fs/promises';
import { clearPageCache } from '../../server/helpers/pageCache';
import { createContentFiles } from '../../server/helpers/contentFiles';
import { fingerprintKindFor } from '../../server/helpers/fingerprint/fingerprintKind';
import { persistFingerprints } from '../../server/helpers/fingerprint/persistFingerprints';
import { persistImageMetas } from '../../server/helpers/imageMetaCompute';
import { logger } from '../../server/helpers/logger';
import type { PrismaClient } from '../../server/helpers/prismaClient';
import { generateVideoThumbnailIfMissing } from '../../server/helpers/video/finalizeVideoThumbnail';
import { buildContentPath, toDataRelativePath } from '../../server/helpers/storage/contentStorage';
import { processThumbnail, saveContentThumbnail } from '../../server/helpers/thumbnail';
import { genFromCbz, genSavedImages } from '../../server/routes/contents/finalize/imageGenerators';
import path from 'node:path';
import { canWriteContentDir, writeSeedMarker } from './seedDirs';
import { placeCachedFiles } from './seedFileCache';
import { GENERATOR_VERSION, buildDbOnlyRows, type SeedFileSpec } from './seedFileSpec';

const MOD = 'seedMaterialize';

export interface MaterializeEnv {
  db: PrismaClient;
  dataDir: string;
  /** true なら音声・動画の指紋も計算する（SEED_FILES_FINGERPRINT=all） */
  fingerprintAll: boolean;
}

export type MaterializeResult = 'files' | 'db-only';

/** DB だけの ContentFile 行を作る（作り直しても重複しない） */
export async function writeDbOnlyRows(
  db: PrismaClient,
  contentId: number,
  spec: SeedFileSpec
): Promise<void> {
  await db.contentFile.deleteMany({ where: { contentId } });
  await db.contentFile.createMany({
    data: buildDbOnlyRows(spec).map((row) => ({ contentId, ...row }))
  });
}

/** 1 ページ目（画像系）から 512px の webp サムネイルを作って保存する */
async function saveFirstPageThumbnail(
  env: MaterializeEnv,
  contentId: number,
  pages: AsyncGenerator<{ buffer: Buffer }>
): Promise<void> {
  try {
    const first = await pages.next();
    if (first.done) return;
    const webp = await processThumbnail(first.value.buffer);
    await saveContentThumbnail(env.db, env.dataDir, contentId, webp);
  } catch (error) {
    logger.warn(MOD, 'サムネイルを作れませんでした', { contentId, error: String(error) });
  } finally {
    await pages.return(undefined);
  }
}

async function derivePageData(
  env: MaterializeEnv,
  contentId: number,
  spec: SeedFileSpec,
  dir: string
): Promise<void> {
  const { db } = env;
  const source = () =>
    spec.kind === 'pages' ? genFromCbz(path.join(dir, 'content.cbz')) : genSavedImages(dir);
  await db.imageMeta.deleteMany({ where: { contentId } });
  await persistImageMetas(db, contentId, source());
  await saveFirstPageThumbnail(env, contentId, source());
}

async function computeFingerprint(env: MaterializeEnv, contentId: number, spec: SeedFileSpec) {
  const isAv = spec.kind === 'audio' || spec.kind === 'video';
  if (isAv && !env.fingerprintAll) return;
  const content = await env.db.content.findUnique({
    where: { id: contentId },
    select: { contentTypeId: true }
  });
  if (!content || fingerprintKindFor(content.contentTypeId) === null) return;
  try {
    await persistFingerprints(env.db, contentId, env.dataDir);
  } catch (error) {
    logger.warn(MOD, '指紋の計算に失敗しました', { contentId, error: String(error) });
  }
}

/**
 * cacheDir のファイル一式を作品の置き先へ配置し、DB の行を導く。
 * 置き先に目印の無いフォルダ（ユーザーのもの）があれば触らず、DB だけの行にする。
 */
export async function materializeContent(
  env: MaterializeEnv,
  contentId: number,
  spec: SeedFileSpec,
  cacheDir: string
): Promise<MaterializeResult> {
  const { db, dataDir } = env;
  const dir = await buildContentPath(contentId, dataDir, db);
  if (!(await canWriteContentDir(dir))) {
    logger.warn(MOD, '目印の無いフォルダがあるためファイルを作りません', { contentId, dir });
    await writeDbOnlyRows(db, contentId, spec);
    return 'db-only';
  }

  // 作り直しのとき、前回の中身が混ざらないよう空にしてから置く
  await fs.rm(dir, { recursive: true, force: true });
  await placeCachedFiles(cacheDir, dir);
  await writeSeedMarker(dir, contentId, GENERATOR_VERSION);
  await clearPageCache(dataDir, contentId);

  const content = await db.content.update({
    where: { id: contentId },
    data: { path: toDataRelativePath(dataDir, dir) },
    select: { contentTypeId: true, thumbnailPath: true }
  });
  await createContentFiles(contentId, dir, content.contentTypeId, db);

  if (spec.kind === 'pages' || spec.kind === 'images') {
    await derivePageData(env, contentId, spec, dir);
  } else if (spec.kind === 'video') {
    await generateVideoThumbnailIfMissing({
      db,
      dataDir,
      contentId,
      existingThumbnailPath: null
    });
  }
  await computeFingerprint(env, contentId, spec);
  return 'files';
}
