// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ZipArchive } from 'archiver';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { taRefModeFor } from '../../../src/utils/markdown/resolveTaRef';
import { listCbzImageEntryNames, resetCbzSortCacheForTest } from '../cbzReader';
import { archiveImagesToCbz } from '../storage';
import {
  createContentRefResolver,
  isFileRefContentType,
  type ContentRefIndexInput
} from './contentRefIndex';
import type { PendingRef } from './pendingRefs';

let dir: string;

beforeEach(() => {
  resetCbzSortCacheForTest();
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-refindex-'));
});
afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

/** 指定した entry 名（フルパス）を持つ zip を実際に作る */
async function makeZip(fileName: string, entries: string[]): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const output = fs.createWriteStream(path.join(dir, fileName));
    const archive = new ZipArchive({ zlib: { level: 0 } });
    output.on('close', () => resolve());
    archive.on('error', reject);
    archive.pipe(output);
    for (const name of entries) archive.append(Buffer.from('x'), { name });
    void archive.finalize();
  });
}

const fileRef = (fileName: string): PendingRef => ({
  slotKey: 'main',
  fileName,
  target: { kind: 'file' }
});
const entryRef = (fileName: string, entryName: string): PendingRef => ({
  slotKey: 'main',
  fileName,
  target: { kind: 'entry', entryName }
});
const pageRef = (fileName: string, page: number): PendingRef => ({
  slotKey: 'main',
  fileName,
  target: { kind: 'page', page }
});

function input(
  contentTypeId: string,
  files: ContentRefIndexInput['content']['files'],
  extra: Partial<ContentRefIndexInput> = {}
): ContentRefIndexInput {
  return {
    articleContentId: 1,
    content: { contentId: 1, contentTypeId, files },
    contentDir: dir,
    ...extra
  };
}

describe('manga / cg（cbz）', () => {
  it('ベースネーム numeric 順（10.png は 2.png の後）で位置 + 1 を返す', async () => {
    await makeZip('a.zip', ['10.png', '2.png', '1.png']);
    const resolve = await createContentRefResolver(
      input('manga', [{ fileIndex: 0, fileName: 'a.zip' }])
    );
    expect(resolve(entryRef('a.zip', '1.png'))).toBe('ta:page/1');
    expect(resolve(entryRef('a.zip', '2.png'))).toBe('ta:page/2');
    expect(resolve(entryRef('a.zip', '10.png'))).toBe('ta:page/3');
  });

  it('ネストした entry はフルパスで引き、並びはベースネーム順', async () => {
    await makeZip('a.zip', ['ch2/1.png', 'ch1/3.png', 'ch1/2.png']);
    const resolve = await createContentRefResolver(
      input('cg', [{ fileIndex: 0, fileName: 'a.zip' }])
    );
    expect(resolve(entryRef('a.zip', 'ch1/2.png'))).toBe('ta:page/2');
    expect(resolve(entryRef('a.zip', 'ch2/1.png'))).toBe('ta:page/1');
    expect(resolve(entryRef('a.zip', 'ch1/3.png'))).toBe('ta:page/3');
    // ベースネームだけでは引けない
    expect(resolve(entryRef('a.zip', '2.png'))).toBeNull();
  });

  it('手元の画像だけ（content.cbz にまとめられた分）は名前で引ける', async () => {
    fs.mkdirSync(path.join(dir, 'stage'));
    const tempFiles = ['10.png', '2.png'].map((n) => {
      const p = path.join(dir, 'stage', n);
      fs.writeFileSync(p, 'x');
      return { path: p, originalName: n };
    });
    await archiveImagesToCbz(dir, tempFiles);
    const resolve = await createContentRefResolver(
      input('manga', [{ fileIndex: 0, fileName: 'content.cbz' }])
    );
    expect(resolve(fileRef('2.png'))).toBe('ta:page/1');
    expect(resolve(fileRef('10.png'))).toBe('ta:page/2');
    expect(resolve(fileRef('3.png'))).toBeNull();
  });

  it('作り直しで改名された画像は renames の最終名で引く', async () => {
    await makeZip('1.cbz', ['p1.png', 'p1_2.png']);
    const resolve = await createContentRefResolver(
      input('manga', [{ fileIndex: 0, fileName: '1.cbz' }], {
        renames: new Map([['p1.png', 'p1_2.png']])
      })
    );
    // 改名後の p1_2.png は numeric 順で p1.png より前（改名しなければ p1.png の位置は 2）
    expect(resolve(fileRef('p1.png'))).toBe('ta:page/1');
    const plain = await createContentRefResolver(
      input('manga', [{ fileIndex: 0, fileName: '1.cbz' }])
    );
    expect(plain(fileRef('p1.png'))).toBe('ta:page/2');
  });

  it('zip そのもの・2 つ目以降の zip・別ファイルとして保存された画像・存在しない entry は null', async () => {
    await makeZip('a.zip', ['1.png']);
    await makeZip('b.zip', ['1.png']);
    const resolve = await createContentRefResolver(
      input('manga', [
        { fileIndex: 0, fileName: 'a.zip' },
        { fileIndex: 1, fileName: 'b.zip' },
        { fileIndex: 2, fileName: '1.png' }
      ])
    );
    expect(resolve(fileRef('a.zip'))).toBeNull();
    expect(resolve(entryRef('b.zip', '1.png'))).toBeNull();
    expect(resolve(fileRef('b.zip'))).toBeNull();
    // 1.png は ContentFile として別に保存されている（cbz の entry ではない）
    expect(resolve(fileRef('1.png'))).toBeNull();
    expect(resolve(entryRef('a.zip', 'zzz.png'))).toBeNull();
    expect(resolve(pageRef('a.zip', 1))).toBeNull();
  });

  it('NFD の名前でも NFC の保存名・entry と一致する', async () => {
    const nfc = 'バラード.png';
    const nfd = nfc.normalize('NFD');
    expect(nfd).not.toBe(nfc);
    await makeZip('作品.zip', [nfc]);
    const resolve = await createContentRefResolver(
      input('manga', [{ fileIndex: 0, fileName: '作品.zip'.normalize('NFD') }])
    );
    expect(resolve(entryRef('作品.zip'.normalize('NFD'), nfd))).toBe('ta:page/1');
  });

  it('参照が多くても cbz を開くのは 1 回だけ', async () => {
    await makeZip('a.zip', ['1.png', '2.png']);
    const listCbzEntries = vi.fn(listCbzImageEntryNames);
    const resolve = await createContentRefResolver(
      input('manga', [{ fileIndex: 0, fileName: 'a.zip' }], { listCbzEntries })
    );
    for (let i = 0; i < 20; i++) resolve(entryRef('a.zip', '2.png'));
    expect(listCbzEntries).toHaveBeenCalledTimes(1);
  });

  it('cbz が開けなければ全て null', async () => {
    const resolve = await createContentRefResolver(
      input('manga', [{ fileIndex: 0, fileName: 'missing.zip' }])
    );
    expect(resolve(entryRef('missing.zip', '1.png'))).toBeNull();
  });
});

describe('image', () => {
  it('ContentFile.fileName の位置 + 1 のページ', async () => {
    const resolve = await createContentRefResolver(
      input('image', [
        { fileIndex: 0, fileName: 'a.png' },
        { fileIndex: 1, fileName: 'b.png' }
      ])
    );
    expect(resolve(fileRef('b.png'))).toBe('ta:page/2');
    expect(resolve(fileRef('c.png'))).toBeNull();
    expect(resolve(entryRef('b.png', 'x.png'))).toBeNull();
  });
});

describe('PDF', () => {
  const pdf = [{ fileIndex: 0, fileName: 'a.pdf', length: 5 }];
  it('総ページ数以内なら ta:page/<p>', async () => {
    const resolve = await createContentRefResolver(input('manga', pdf));
    expect(resolve(pageRef('a.pdf', 5))).toBe('ta:page/5');
    expect(resolve(pageRef('a.pdf', 6))).toBeNull();
    expect(resolve(fileRef('a.pdf'))).toBeNull();
  });
});

describe('file 系', () => {
  it('音声はトラック順に並び替わった後の fileIndex を返す', async () => {
    const resolve = await createContentRefResolver(
      input('audio', [
        { fileIndex: 0, fileName: 'b.mp3' },
        { fileIndex: 1, fileName: 'a.mp3' }
      ])
    );
    expect(resolve(fileRef('a.mp3'))).toBe('ta:file/1');
    expect(resolve(fileRef('b.mp3'))).toBe('ta:file/0');
  });

  it('originalName でも引け、entry 参照は zip ファイル全体になる', async () => {
    const resolve = await createContentRefResolver(
      input('files', [
        { fileIndex: 0, fileName: '0001.zip', originalName: '資料.zip' },
        { fileIndex: 1, fileName: 'x.txt' }
      ])
    );
    expect(resolve(fileRef('資料.zip'.normalize('NFD')))).toBe('ta:file/0');
    expect(resolve(entryRef('0001.zip', 'a/b.png'))).toBe('ta:file/0');
    expect(resolve(fileRef('none.zip'))).toBeNull();
    expect(resolve(pageRef('x.txt', 1))).toBeNull();
  });

  it('形式の集合はフロントの taRefModeFor と一致する', () => {
    const types = [
      'manga',
      'cg',
      'image',
      'video',
      'voice',
      'audio',
      'novel',
      'files',
      'game',
      'x'
    ];
    for (const t of types) {
      expect(isFileRefContentType(t)).toBe(taRefModeFor(t) === 'files');
    }
  });

  it('未知の形式は null', async () => {
    const resolve = await createContentRefResolver(
      input('unknown', [{ fileIndex: 0, fileName: 'a' }])
    );
    expect(resolve(fileRef('a'))).toBeNull();
  });
});

describe('差分（家族の別の作品）', () => {
  it('ta:content/<id>/… の形で返す', async () => {
    const resolve = await createContentRefResolver({
      articleContentId: 1,
      content: {
        contentId: 7,
        contentTypeId: 'audio',
        files: [{ fileIndex: 0, fileName: 'a.mp3' }]
      },
      contentDir: dir
    });
    expect(resolve(fileRef('a.mp3'))).toBe('ta:content/7/file/0');
  });
});
