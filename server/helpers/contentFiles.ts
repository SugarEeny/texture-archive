import * as fs from 'fs';
import * as path from 'path';
import type { PrismaClient } from './prismaClient';
import { getContentLength, getContentFrameRate } from './fileLength';
import { readAudioTags, type AudioFileTags } from './audio/audioTags';
import { sortByTrackOrder } from './audio/trackOrder';

type Db = PrismaClient;

type TagReader = (filePath: string) => Promise<AudioFileTags | null>;

export interface CreateContentFilesOptions {
  /** タグ読み取り。既定は music-metadata（テストからの差し替え用に注入可能） */
  readTags?: TagReader;
}

const isAudio = (contentTypeId: string | null | undefined) =>
  contentTypeId === 'audio' || contentTypeId === 'voice';

/** ContentFile へ書き込む音声タグ列。音声以外・解析失敗時は全て null */
function tagColumns(tags: AudioFileTags | null) {
  return {
    trackTitle: tags?.title ?? null,
    trackArtist: tags?.artist ?? null,
    albumName: tags?.album ?? null,
    trackNo: tags?.trackNo ?? null,
    discNo: tags?.discNo ?? null
  };
}

/** その作品に ContentFile がまだ 1 行も無いか。音声以外は問い合わせずに false */
async function isFirstRegistration(
  contentId: number,
  db: Db,
  contentTypeId: string | null | undefined
): Promise<boolean> {
  if (!isAudio(contentTypeId)) return false;
  return (await db.contentFile.count({ where: { contentId } })) === 0;
}

/**
 * 既存の行の fileName → originalName。元の名前は fileIndex でなく保存名に付いて回らせる
 * （作り直しで fileIndex がずれても、別のファイルの名前を出さないため）。
 * 新しく入ったファイル・手で上げたファイルは表に無い / null で、null のまま
 */
async function loadOriginalNames(contentId: number, db: Db): Promise<Map<string, string | null>> {
  const rows = await db.contentFile.findMany({
    where: { contentId },
    select: { fileName: true, originalName: true }
  });
  const names = new Map<string, string | null>();
  for (const r of rows) {
    if (r.fileName !== null) names.set(r.fileName, r.originalName);
  }
  return names;
}

/** savedPath（ファイルまたはフォルダ）に応じてContentFileレコードを作成/更新する */
export async function createContentFiles(
  contentId: number,
  savedPath: string,
  contentTypeId: string | null | undefined,
  db: Db,
  options: CreateContentFilesOptions = {}
): Promise<void> {
  const readTags = options.readTags ?? readAudioTags;
  const stat = fs.statSync(savedPath);
  const prevNames = await loadOriginalNames(contentId, db);

  if (stat.isDirectory()) {
    const names = fs
      .readdirSync(savedPath, { withFileTypes: true })
      .filter((e) => e.isFile() && !e.name.startsWith('.')) // .DS_Store / ._* などの隠しファイルを除外
      .map((e) => e.name)
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

    // 音声のみタグを先読みする。互いに独立した I/O なので並列で走らせる
    const tagged = isAudio(contentTypeId)
      ? await Promise.all(
          names.map(async (name) => ({ name, tags: await readTags(path.join(savedPath, name)) }))
        )
      : names.map((name) => ({ name, tags: null }));

    // 初回登録に限りトラック番号順で採番する。既存行がある場合（リビルド・
    // ファイル差し替え）に振り直すと、fileIndex を基準に持つ進捗・ブックマークが
    // 別のトラックを指してしまう
    const files = (await isFirstRegistration(contentId, db, contentTypeId))
      ? (sortByTrackOrder(tagged) ?? tagged)
      : tagged;

    for (let i = 0; i < files.length; i++) {
      const { name, tags: rawTags } = files[i];
      const filePath = path.join(savedPath, name);
      const fileSize = BigInt(fs.statSync(filePath).size);
      const length = await getContentLength(filePath, contentTypeId);
      const frameRate = await getContentFrameRate(filePath, contentTypeId);
      const tags = tagColumns(rawTags);
      const originalName = prevNames.get(name) ?? null;
      await db.contentFile.upsert({
        where: { contentId_fileIndex: { contentId, fileIndex: i } },
        create: {
          contentId,
          fileIndex: i,
          fileName: name,
          originalName,
          length,
          fileSize,
          frameRate,
          ...tags
        },
        update: { fileName: name, originalName, length, fileSize, frameRate, ...tags }
      });
    }
    // ディスク実体に無い stale な高 fileIndex 行を削除（リビルド後の整合性保証）
    await db.contentFile.deleteMany({ where: { contentId, fileIndex: { gte: files.length } } });
  } else {
    const fileSize = BigInt(fs.statSync(savedPath).size);
    const length = await getContentLength(savedPath, contentTypeId);
    const frameRate = await getContentFrameRate(savedPath, contentTypeId);
    const tags = tagColumns(isAudio(contentTypeId) ? await readTags(savedPath) : null);
    const fileName = path.basename(savedPath);
    const originalName = prevNames.get(fileName) ?? null;
    await db.contentFile.upsert({
      where: { contentId_fileIndex: { contentId, fileIndex: 0 } },
      create: {
        contentId,
        fileIndex: 0,
        fileName,
        originalName,
        length,
        fileSize,
        frameRate,
        ...tags
      },
      update: { fileName, originalName, length, fileSize, frameRate, ...tags }
    });
  }
}
