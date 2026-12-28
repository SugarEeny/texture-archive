// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import sharp from 'sharp';
import { ZipArchive } from 'archiver';
import { resolveBookmarkAnchor } from './bookmarkAnchor';
import type { ViewerContentLike } from './viewerPaging';

let tmpDir: string;

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-anchor-test-'));
});
afterEach(() => {
  if (fs.existsSync(tmpDir)) fs.rmSync(tmpDir, { recursive: true, force: true });
});

const makePng = (): Promise<Buffer> =>
  sharp({ create: { width: 4, height: 4, channels: 3, background: { r: 10, g: 20, b: 30 } } })
    .png()
    .toBuffer();

async function buildCbz(destPath: string, names: string[]): Promise<void> {
  const buf = await makePng();
  await new Promise<void>((resolve, reject) => {
    const out = fs.createWriteStream(destPath);
    const arc = new ZipArchive({ zlib: { level: 0 } });
    out.on('close', resolve);
    arc.on('error', reject);
    arc.pipe(out);
    for (const n of names) arc.append(buf, { name: n });
    arc.finalize();
  });
}

describe('resolveBookmarkAnchor / manga (cbz)', () => {
  it('page 2 → filePath=cbz名, fileName=cbz内 2 番目のエントリ名', async () => {
    const cbzPath = path.join(tmpDir, '1.cbz');
    await buildCbz(cbzPath, ['p001.jpg', 'p002.jpg', 'p003.jpg']);

    const content: ViewerContentLike = {
      contentTypeId: 'manga',
      path: tmpDir, // DATA_DIR が '' の場合 path がそのまま使われる
      contentFiles: [{ fileIndex: 0, fileName: '1.cbz', length: 3 }]
    };

    const anchor = await resolveBookmarkAnchor(content, 2, '');
    expect(anchor.filePath).toBe('1.cbz');
    expect(anchor.fileName).toBe('p002.jpg');
    expect(anchor.fileIndex).toBe(0);
  });
});

describe('resolveBookmarkAnchor / image (独立ファイル)', () => {
  it('page 2 → filePath=2 番目の画像ファイル名, fileName=null', async () => {
    // image タイプはファイルが実在しなくても resolvePageLocation は fileName を返すだけ
    const content: ViewerContentLike = {
      contentTypeId: 'image',
      path: tmpDir,
      contentFiles: [
        { fileIndex: 0, fileName: 'a.png', length: null },
        { fileIndex: 1, fileName: 'b.png', length: null },
        { fileIndex: 2, fileName: 'c.png', length: null }
      ]
    };

    const anchor = await resolveBookmarkAnchor(content, 2, '');
    expect(anchor.filePath).toBe('b.png');
    expect(anchor.fileName).toBeNull();
    expect(anchor.fileIndex).toBe(1);
  });
});

describe('resolveBookmarkAnchor / 非ビューアタイプ', () => {
  it('video → filePath/fileName ともに null, fileIndex=0', async () => {
    const content: ViewerContentLike = {
      contentTypeId: 'video',
      path: tmpDir,
      contentFiles: [{ fileIndex: 0, fileName: 'movie.mp4', length: null }]
    };

    const anchor = await resolveBookmarkAnchor(content, 1, '');
    expect(anchor.filePath).toBeNull();
    expect(anchor.fileName).toBeNull();
    expect(anchor.fileIndex).toBe(0);
  });
});

describe('resolveBookmarkAnchor / novel (テキスト)', () => {
  it('novel → fileIndex=0 の本文ファイルを filePath アンカーにする', async () => {
    const content: ViewerContentLike = {
      contentTypeId: 'novel',
      path: tmpDir,
      contentFiles: [{ fileIndex: 0, fileName: '本文.txt', length: null }]
    };

    const anchor = await resolveBookmarkAnchor(content, 1200, '');
    expect(anchor.filePath).toBe('本文.txt');
    expect(anchor.fileName).toBeNull();
    expect(anchor.fileIndex).toBe(0);
  });

  it('novel でファイルが無い場合は従来どおり null アンカー', async () => {
    const content: ViewerContentLike = {
      contentTypeId: 'novel',
      path: tmpDir,
      contentFiles: []
    };

    const anchor = await resolveBookmarkAnchor(content, 1, '');
    expect(anchor.filePath).toBeNull();
    expect(anchor.fileName).toBeNull();
    expect(anchor.fileIndex).toBe(0);
  });
});

describe('resolveBookmarkAnchor / ベストエフォート', () => {
  it('cbzReader がエラーでも throw せず null を返す', async () => {
    // cbz ファイルが実在しない → listCbzImageNames が throw → ベストエフォートで null
    const content: ViewerContentLike = {
      contentTypeId: 'manga',
      path: tmpDir,
      contentFiles: [{ fileIndex: 0, fileName: 'nonexistent.cbz', length: 5 }]
    };

    const anchor = await resolveBookmarkAnchor(content, 1, '');
    // filePath は取れるが fileName は null になる（cbz 読み取り失敗）
    expect(anchor.filePath).toBe('nonexistent.cbz');
    expect(anchor.fileName).toBeNull();
  });
});
