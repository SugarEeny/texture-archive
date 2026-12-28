// @vitest-environment node
import { describe, it, expect, vi } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createContentFiles } from './contentFiles';
import type { AudioFileTags } from './audio/audioTags';

function makeTmpFile(content = 'hello world'): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-cfiles-test-'));
  const filePath = path.join(dir, 'test.txt');
  fs.writeFileSync(filePath, content);
  return filePath;
}

function makeTmpDir(files: Record<string, string>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-cfiles-test-'));
  for (const [name, content] of Object.entries(files)) {
    fs.writeFileSync(path.join(dir, name), content);
  }
  return dir;
}

/** 既存の行（fileName → originalName）。findMany が返す。既定は無し */
type ExistingRow = { fileName: string; originalName: string | null };

function makeMockDb(existingFileCount = 0, existingRows: ExistingRow[] = []) {
  const upsert = vi.fn().mockResolvedValue({});
  const deleteMany = vi.fn().mockResolvedValue({});
  const count = vi.fn().mockResolvedValue(existingFileCount);
  const findMany = vi.fn().mockResolvedValue(existingRows);
  return {
    contentFile: { upsert, deleteMany, count, findMany },
    _upsert: upsert
  };
}

/** upsert 呼び出しから fileIndex 昇順のファイル名を取り出す */
function upsertedNamesByIndex(db: ReturnType<typeof makeMockDb>): string[] {
  const calls = db._upsert.mock.calls as [
    { where: { contentId_fileIndex: { fileIndex: number } }; create: { fileName: string } }
  ][];
  return [...calls]
    .sort(
      (a, b) => a[0].where.contentId_fileIndex.fileIndex - b[0].where.contentId_fileIndex.fileIndex
    )
    .map((c) => c[0].create.fileName);
}

describe('createContentFiles', () => {
  it('.DS_Store などの隠しファイルを除外し、cbz が fileIndex 0 で索引される', async () => {
    // .DS_Store がソート上先頭に来る実環境と同じ構成
    const dir = makeTmpDir({
      '.DS_Store': 'mac finder junk',
      'manga.cbz': 'fake cbz content'
    });
    const db = makeMockDb();

    await createContentFiles(1, dir, 'manga', db as never);

    // .DS_Store は upsert されない
    const calledNames: string[] = (
      db._upsert.mock.calls as [{ create: { fileName: string } }][]
    ).map((c) => c[0].create.fileName);
    expect(calledNames).not.toContain('.DS_Store');
    expect(calledNames).toContain('manga.cbz');
    // cbz が fileIndex 0 に来ている
    const call = db._upsert.mock.calls[0][0] as {
      where: { contentId_fileIndex: { fileIndex: number } };
    };
    expect(call.where.contentId_fileIndex.fileIndex).toBe(0);

    fs.rmSync(dir, { recursive: true });
  });

  it('stale な高 fileIndex 行を deleteMany で削除する（prune）', async () => {
    // ファイルが 1 件のみのディレクトリで、旧来の fileIndex>=1 を prune する
    const dir = makeTmpDir({ 'only.cbz': 'single file' });
    const deleteMany = vi.fn().mockResolvedValue({});
    const db = {
      contentFile: {
        upsert: vi.fn().mockResolvedValue({}),
        deleteMany,
        findMany: vi.fn().mockResolvedValue([])
      },
      _upsert: vi.fn()
    };
    db._upsert = db.contentFile.upsert;

    await createContentFiles(99, dir, 'manga', db as never);

    expect(db.contentFile.deleteMany).toHaveBeenCalledWith({
      where: { contentId: 99, fileIndex: { gte: 1 } }
    });

    fs.rmSync(dir, { recursive: true });
  });

  it('単一ファイルで fileSize が fs.statSync の値で保存される', async () => {
    const filePath = makeTmpFile('hello world');
    const expectedSize = BigInt(fs.statSync(filePath).size);
    const db = makeMockDb();

    await createContentFiles(1, filePath, null, db as never);

    expect(db._upsert).toHaveBeenCalledOnce();
    const call = db._upsert.mock.calls[0][0];
    expect(call.create.fileSize).toBe(expectedSize);
    expect(call.update.fileSize).toBe(expectedSize);

    fs.rmSync(path.dirname(filePath), { recursive: true });
  });

  it('ディレクトリ内の複数ファイルで各 fileSize が保存される', async () => {
    const dir = makeTmpDir({ 'a.txt': 'aaa', 'b.txt': 'bbbbb' });
    const sizeA = BigInt(fs.statSync(path.join(dir, 'a.txt')).size);
    const sizeB = BigInt(fs.statSync(path.join(dir, 'b.txt')).size);
    const db = makeMockDb();

    await createContentFiles(1, dir, null, db as never);

    expect(db._upsert).toHaveBeenCalledTimes(2);
    const sizes = (db._upsert.mock.calls as [{ create: { fileSize: bigint } }][]).map(
      (c) => c[0].create.fileSize
    );
    expect(sizes).toContain(sizeA);
    expect(sizes).toContain(sizeB);

    fs.rmSync(dir, { recursive: true });
  });
});

// タグ読み取りは引数で注入する。music-metadata は別モジュール内の動的 import のため
// vi.mock が効かない（docs/lessons.md「vi.mock は別モジュール内の動的 import に効かない」）
const stubTags = (byName: Record<string, Partial<AudioFileTags>>) => async (filePath: string) => {
  const found = byName[path.basename(filePath)];
  if (!found) return null;
  return { title: null, artist: null, album: null, trackNo: null, discNo: null, ...found };
};

describe('createContentFiles — 音声のトラックメタデータ', () => {
  it('audio では埋め込みタグを ContentFile へ保存する', async () => {
    const dir = makeTmpDir({ 'a.mp3': 'x' });
    const db = makeMockDb();

    await createContentFiles(1, dir, 'audio', db as never, {
      readTags: stubTags({
        'a.mp3': {
          title: '星の航路',
          artist: '佐藤ひとし',
          album: 'ナイトフライト',
          trackNo: 3,
          discNo: 2
        }
      })
    });

    const call = db._upsert.mock.calls[0][0];
    expect(call.create).toMatchObject({
      fileName: 'a.mp3',
      trackTitle: '星の航路',
      trackArtist: '佐藤ひとし',
      albumName: 'ナイトフライト',
      trackNo: 3,
      discNo: 2
    });

    fs.rmSync(dir, { recursive: true });
  });

  it('音声以外の種別ではタグを読みに行かない', async () => {
    // manga/CG/video で全ファイル分の解析コストを払わないことの保証
    const dir = makeTmpDir({ 'p1.jpg': 'x', 'p2.jpg': 'x' });
    const db = makeMockDb();
    const readTags = vi.fn().mockResolvedValue(null);

    await createContentFiles(1, dir, 'cg', db as never, { readTags });

    expect(readTags).not.toHaveBeenCalled();
    expect(db._upsert.mock.calls[0][0].create.trackTitle).toBeNull();

    fs.rmSync(dir, { recursive: true });
  });
});

describe('createContentFiles — トラック順の採番', () => {
  // ファイル名の自然順（intro→outro→verse）とトラック番号（3→1→2）が食い違う構成
  const scrambled = { 'intro.mp3': 'x', 'outro.mp3': 'x', 'verse.mp3': 'x' };
  const scrambledTags = stubTags({
    'intro.mp3': { trackNo: 3 },
    'outro.mp3': { trackNo: 1 },
    'verse.mp3': { trackNo: 2 }
  });

  it('初回登録の音声はトラック番号順に fileIndex を振る', async () => {
    const dir = makeTmpDir(scrambled);
    const db = makeMockDb(0);

    await createContentFiles(1, dir, 'audio', db as never, { readTags: scrambledTags });

    expect(upsertedNamesByIndex(db)).toEqual(['outro.mp3', 'verse.mp3', 'intro.mp3']);

    fs.rmSync(dir, { recursive: true });
  });

  it('既に ContentFile がある作品では並べ替えない（進捗・ブックマークが fileIndex 基準のため）', async () => {
    const dir = makeTmpDir(scrambled);
    const db = makeMockDb(3);

    await createContentFiles(1, dir, 'audio', db as never, { readTags: scrambledTags });

    expect(upsertedNamesByIndex(db)).toEqual(['intro.mp3', 'outro.mp3', 'verse.mp3']);

    fs.rmSync(dir, { recursive: true });
  });

  it('トラック番号が揃っていなければファイル名の自然順を保つ', async () => {
    const dir = makeTmpDir(scrambled);
    const db = makeMockDb(0);
    // outro.mp3 だけタグが無い
    const partial = stubTags({ 'intro.mp3': { trackNo: 3 }, 'verse.mp3': { trackNo: 2 } });

    await createContentFiles(1, dir, 'audio', db as never, { readTags: partial });

    expect(upsertedNamesByIndex(db)).toEqual(['intro.mp3', 'outro.mp3', 'verse.mp3']);

    fs.rmSync(dir, { recursive: true });
  });

  it('並べ替えても各ファイルのタグは取り違えない', async () => {
    const dir = makeTmpDir(scrambled);
    const db = makeMockDb(0);
    const titled = stubTags({
      'intro.mp3': { trackNo: 3, title: '3曲目' },
      'outro.mp3': { trackNo: 1, title: '1曲目' },
      'verse.mp3': { trackNo: 2, title: '2曲目' }
    });

    await createContentFiles(1, dir, 'audio', db as never, { readTags: titled });

    const calls = db._upsert.mock.calls as [
      { create: { fileName: string; trackTitle: string | null } }
    ][];
    expect(calls.map((c) => [c[0].create.fileName, c[0].create.trackTitle])).toEqual([
      ['outro.mp3', '1曲目'],
      ['verse.mp3', '2曲目'],
      ['intro.mp3', '3曲目']
    ]);

    fs.rmSync(dir, { recursive: true });
  });
});

describe('createContentFiles — 元の名前（originalName）は保存名に付いて回る', () => {
  type Call = {
    create: { fileName: string; originalName: string | null };
    update: { fileName: string; originalName: string | null };
  };
  const byName = (db: ReturnType<typeof makeMockDb>) =>
    new Map((db._upsert.mock.calls as [Call][]).map((c) => [c[0].create.fileName, c[0]]));

  it('作り直しで fileIndex がずれても、保存名の元の名前がそのまま付く（新しいファイルは null）', async () => {
    // 以前は 0001.mp3 / 0002.mp3 の 2 本。作り直しで 0001 が消え、0002 が fileIndex 0 になり 0003 が増えた
    const dir = makeTmpDir({ '0002.mp3': 'x', '0003.mp3': 'x' });
    const db = makeMockDb(2, [
      { fileName: '0001.mp3', originalName: 'intro.mp3' },
      { fileName: '0002.mp3', originalName: 'verse.mp3' }
    ]);

    await createContentFiles(1, dir, 'other', db as never);

    const calls = byName(db);
    expect(calls.get('0002.mp3')?.create.originalName).toBe('verse.mp3');
    expect(calls.get('0002.mp3')?.update.originalName).toBe('verse.mp3');
    expect(calls.get('0003.mp3')?.create.originalName).toBeNull();
    expect(calls.get('0003.mp3')?.update.originalName).toBeNull();

    fs.rmSync(dir, { recursive: true });
  });

  it('手で上げた作品（originalName が null の行）は null のまま', async () => {
    const dir = makeTmpDir({ 'a.txt': 'x' });
    const db = makeMockDb(1, [{ fileName: 'a.txt', originalName: null }]);

    await createContentFiles(1, dir, null, db as never);

    expect(byName(db).get('a.txt')?.update.originalName).toBeNull();

    fs.rmSync(dir, { recursive: true });
  });

  it('単一ファイルでも保存名の元の名前を引き継ぐ', async () => {
    const filePath = makeTmpFile('x');
    const db = makeMockDb(1, [{ fileName: 'test.txt', originalName: '元.txt' }]);

    await createContentFiles(1, filePath, null, db as never);

    const call = db._upsert.mock.calls[0][0] as Call;
    expect(call.create.originalName).toBe('元.txt');
    expect(call.update.originalName).toBe('元.txt');

    fs.rmSync(path.dirname(filePath), { recursive: true });
  });

  it('既存の行は contentId で、fileName と originalName だけを読む', async () => {
    const dir = makeTmpDir({ 'a.txt': 'x' });
    const db = makeMockDb();

    await createContentFiles(7, dir, null, db as never);

    expect(db.contentFile.findMany).toHaveBeenCalledWith({
      where: { contentId: 7 },
      select: { fileName: true, originalName: true }
    });

    fs.rmSync(dir, { recursive: true });
  });
});
