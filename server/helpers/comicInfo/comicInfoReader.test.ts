// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { ZipArchive } from 'archiver';
import {
  readComicInfo,
  readComicInfoExisting,
  verifyComicInfoConsistency,
  resetComicInfoCacheForTest,
  _comicInfoCacheSizeForTest,
  COMIC_INFO_CACHE_MAX
} from './comicInfoReader';
import { MDC_NOTES_SIGNATURE } from './comicInfoVocabulary';
import { MAX_COMIC_INFO_BYTES } from '../archiveLimits';

let tmpDir: string;

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-comicinfo-test-'));
  resetComicInfoCacheForTest();
});

afterEach(() => {
  if (fs.existsSync(tmpDir)) fs.rmSync(tmpDir, { recursive: true, force: true });
});

async function buildCbz(
  destPath: string,
  entries: { name: string; buffer: Buffer }[]
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const out = fs.createWriteStream(destPath);
    const archive = new ZipArchive({ zlib: { level: 0 } });
    out.on('close', () => resolve());
    archive.on('error', reject);
    archive.pipe(out);
    for (const e of entries) archive.append(e.buffer, { name: e.name });
    archive.finalize();
  });
}

const xmlEntry = (xml: string, name = 'ComicInfo.xml') => ({
  name,
  buffer: Buffer.from(xml, 'utf8')
});

const imageEntries = (count: number) =>
  Array.from({ length: count }, (_, i) => ({
    name: `${String(i + 1).padStart(3, '0')}.jpg`,
    buffer: Buffer.from(`image-${i}`)
  }));

const XML_3PAGES = `<?xml version="1.0" encoding="utf-8"?>
<ComicInfo>
  <PageCount>3</PageCount>
  <Pages>
    <Page Image="0" Type="FrontCover" />
    <Page Image="1" DoublePage="true" />
    <Page Image="2" />
  </Pages>
</ComicInfo>`;

describe('readComicInfo', () => {
  it('cbz 内の ComicInfo.xml を読んでパース結果を返す', async () => {
    const cbzPath = path.join(tmpDir, 'test.cbz');
    await buildCbz(cbzPath, [xmlEntry(XML_3PAGES), ...imageEntries(3)]);

    const result = await readComicInfo(cbzPath, 3);

    expect(result.ok).toBe(true);
    expect(result.ok && result.data.pages).toEqual([
      { image: 0, type: 'FrontCover', doublePage: false, bookmark: null },
      { image: 1, type: null, doublePage: true, bookmark: null },
      { image: 2, type: null, doublePage: false, bookmark: null }
    ]);
  });

  it('ComicInfo.xml が上限より大きければ読まずに not-found（展開してメモリに載せない）', async () => {
    const cbzPath = path.join(tmpDir, 'huge-meta.cbz');
    const padding = `<!--${'x'.repeat(MAX_COMIC_INFO_BYTES)}-->`;
    await buildCbz(cbzPath, [
      xmlEntry(XML_3PAGES.replace('<ComicInfo>', `<ComicInfo>${padding}`)),
      ...imageEntries(3)
    ]);

    const result = await readComicInfo(cbzPath, 3);

    expect(result).toEqual({ ok: false, reason: 'not-found' });
  });

  it('ComicInfo.xml が無ければ not-found', async () => {
    const cbzPath = path.join(tmpDir, 'no-meta.cbz');
    await buildCbz(cbzPath, imageEntries(3));

    expect(await readComicInfo(cbzPath, 3)).toEqual({ ok: false, reason: 'not-found' });
  });

  it('ComicInfo ルートが無い XML は parse-error', async () => {
    const cbzPath = path.join(tmpDir, 'bad.cbz');
    await buildCbz(cbzPath, [xmlEntry('<Other />'), ...imageEntries(3)]);

    expect(await readComicInfo(cbzPath, 3)).toEqual({ ok: false, reason: 'parse-error' });
  });

  // ズレた制御を見せるより、丸ごと無視して従来の自動判定に戻す方が安全
  it('PageCount が実際の画像枚数と食い違えば page-count-mismatch', async () => {
    const cbzPath = path.join(tmpDir, 'mismatch.cbz');
    await buildCbz(cbzPath, [xmlEntry(XML_3PAGES), ...imageEntries(5)]);

    expect(await readComicInfo(cbzPath, 5)).toEqual({
      ok: false,
      reason: 'page-count-mismatch'
    });
  });

  it('Image が実際の画像枚数の範囲外なら page-count-mismatch', async () => {
    const xml = `<ComicInfo><Pages>
      <Page Image="0" /><Page Image="9" />
    </Pages></ComicInfo>`;
    const cbzPath = path.join(tmpDir, 'oob.cbz');
    await buildCbz(cbzPath, [xmlEntry(xml), ...imageEntries(3)]);

    expect(await readComicInfo(cbzPath, 3)).toEqual({
      ok: false,
      reason: 'page-count-mismatch'
    });
  });

  it('Pages が空なら page-count-mismatch', async () => {
    const cbzPath = path.join(tmpDir, 'empty-pages.cbz');
    await buildCbz(cbzPath, [xmlEntry('<ComicInfo><PageCount>3</PageCount></ComicInfo>')]);

    expect(await readComicInfo(cbzPath, 3)).toEqual({
      ok: false,
      reason: 'page-count-mismatch'
    });
  });

  it('PageCount が無くても Image が範囲内なら ok', async () => {
    const xml = `<ComicInfo><Pages><Page Image="0" /><Page Image="1" /></Pages></ComicInfo>`;
    const cbzPath = path.join(tmpDir, 'no-count.cbz');
    await buildCbz(cbzPath, [xmlEntry(xml), ...imageEntries(3)]);

    expect((await readComicInfo(cbzPath, 3)).ok).toBe(true);
  });

  it('フォルダ配下の ComicInfo.xml も読む', async () => {
    const cbzPath = path.join(tmpDir, 'nested.cbz');
    await buildCbz(cbzPath, [xmlEntry(XML_3PAGES, 'vol1/ComicInfo.xml'), ...imageEntries(3)]);

    expect((await readComicInfo(cbzPath, 3)).ok).toBe(true);
  });

  it('壊れた zip は not-found として縮退する', async () => {
    const cbzPath = path.join(tmpDir, 'broken.cbz');
    fs.writeFileSync(cbzPath, Buffer.from('not a zip at all'));

    expect(await readComicInfo(cbzPath, 3)).toEqual({ ok: false, reason: 'not-found' });
  });
});

describe('readComicInfo キャッシュ', () => {
  it('2回目も同じ結果を返す', async () => {
    const cbzPath = path.join(tmpDir, 'cached.cbz');
    await buildCbz(cbzPath, [xmlEntry(XML_3PAGES), ...imageEntries(3)]);

    const first = await readComicInfo(cbzPath, 3);
    const second = await readComicInfo(cbzPath, 3);
    expect(second).toEqual(first);
    expect(second.ok).toBe(true);
  });

  // 検証は imageCount 依存なので、キャッシュしてよいのはパース結果まで
  it('同じ cbz でも imageCount が変われば検証し直す', async () => {
    const cbzPath = path.join(tmpDir, 'recheck.cbz');
    await buildCbz(cbzPath, [xmlEntry(XML_3PAGES), ...imageEntries(3)]);

    expect((await readComicInfo(cbzPath, 3)).ok).toBe(true);
    expect(await readComicInfo(cbzPath, 5)).toEqual({
      ok: false,
      reason: 'page-count-mismatch'
    });
  });

  it('cbz を差し替えたら新しい ComicInfo を返す', async () => {
    const cbzPath = path.join(tmpDir, 'replaced.cbz');
    await buildCbz(cbzPath, [xmlEntry(XML_3PAGES), ...imageEntries(3)]);
    expect((await readComicInfo(cbzPath, 3)).ok).toBe(true);

    fs.rmSync(cbzPath);
    await buildCbz(cbzPath, imageEntries(3));

    expect(await readComicInfo(cbzPath, 3)).toEqual({ ok: false, reason: 'not-found' });
  });

  it('上限を超えたエントリは追い出される', async () => {
    for (let i = 0; i < COMIC_INFO_CACHE_MAX + 5; i++) {
      const cbzPath = path.join(tmpDir, `bulk-${i}.cbz`);
      await buildCbz(cbzPath, [xmlEntry(XML_3PAGES), ...imageEntries(3)]);
      await readComicInfo(cbzPath, 3);
    }
    expect(_comicInfoCacheSizeForTest()).toBeLessThanOrEqual(COMIC_INFO_CACHE_MAX);
  });
});

describe('readComicInfoExisting', () => {
  it('ファイルが無ければ none', async () => {
    const cbzPath = path.join(tmpDir, 'missing.cbz');
    expect(await readComicInfoExisting(cbzPath)).toBe('none');
  });

  it('ComicInfo.xml が無い cbz は none', async () => {
    const cbzPath = path.join(tmpDir, 'no-meta.cbz');
    await buildCbz(cbzPath, imageEntries(3));
    expect(await readComicInfoExisting(cbzPath)).toBe('none');
  });

  it('署名入りの Notes なら mdc', async () => {
    const xml = `<ComicInfo><Notes>${MDC_NOTES_SIGNATURE}</Notes></ComicInfo>`;
    const cbzPath = path.join(tmpDir, 'mdc.cbz');
    await buildCbz(cbzPath, [xmlEntry(xml), ...imageEntries(3)]);
    expect(await readComicInfoExisting(cbzPath)).toBe('mdc');
  });

  it('署名の無い Notes は foreign', async () => {
    const xml = `<ComicInfo><Notes>ComicRack で編集</Notes></ComicInfo>`;
    const cbzPath = path.join(tmpDir, 'foreign.cbz');
    await buildCbz(cbzPath, [xmlEntry(xml), ...imageEntries(3)]);
    expect(await readComicInfoExisting(cbzPath)).toBe('foreign');
  });

  // 分類に PageCount との整合は問わない（<Notes> さえ読めれば判定できるため）
  it('PageCount が実枚数と不一致でも Notes があれば分類できる', async () => {
    const xml = `<ComicInfo><PageCount>99</PageCount><Notes>${MDC_NOTES_SIGNATURE}</Notes></ComicInfo>`;
    const cbzPath = path.join(tmpDir, 'mismatch-notes.cbz');
    await buildCbz(cbzPath, [xmlEntry(xml), ...imageEntries(3)]);
    expect(await readComicInfoExisting(cbzPath)).toBe('mdc');
  });

  it('ComicInfo ルートの無い壊れた XML は foreign', async () => {
    const cbzPath = path.join(tmpDir, 'bad-root.cbz');
    await buildCbz(cbzPath, [xmlEntry('<Other />'), ...imageEntries(3)]);
    expect(await readComicInfoExisting(cbzPath)).toBe('foreign');
  });

  it('壊れた zip は none として縮退する', async () => {
    const cbzPath = path.join(tmpDir, 'broken-existing.cbz');
    fs.writeFileSync(cbzPath, Buffer.from('not a zip at all'));
    expect(await readComicInfoExisting(cbzPath)).toBe('none');
  });
});

describe('verifyComicInfoConsistency', () => {
  it('整合していれば true', async () => {
    const cbzPath = path.join(tmpDir, 'consistent.cbz');
    await buildCbz(cbzPath, [xmlEntry(XML_3PAGES), ...imageEntries(3)]);
    expect(await verifyComicInfoConsistency(cbzPath, 3)).toBe(true);
  });

  it('PageCount が実枚数と不一致なら false', async () => {
    const cbzPath = path.join(tmpDir, 'inconsistent.cbz');
    await buildCbz(cbzPath, [xmlEntry(XML_3PAGES), ...imageEntries(5)]);
    expect(await verifyComicInfoConsistency(cbzPath, 5)).toBe(false);
  });

  it('ファイルが無ければ false', async () => {
    const cbzPath = path.join(tmpDir, 'missing-verify.cbz');
    expect(await verifyComicInfoConsistency(cbzPath, 3)).toBe(false);
  });

  it('キャッシュ（LRU）を経由しない', async () => {
    const cbzPath = path.join(tmpDir, 'no-cache.cbz');
    await buildCbz(cbzPath, [xmlEntry(XML_3PAGES), ...imageEntries(3)]);

    await verifyComicInfoConsistency(cbzPath, 3);
    await verifyComicInfoConsistency(cbzPath, 3);

    expect(_comicInfoCacheSizeForTest()).toBe(0);
  });
});
