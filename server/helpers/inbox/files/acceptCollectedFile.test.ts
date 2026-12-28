// @vitest-environment node
/**
 * 実体ファイル1件の受け入れ（`acceptCollectedFile` / `completeFileSet`）の結合テスト
 * （実 DB + 一時ディレクトリ）。
 *
 * collectedFileSet を作る・消すため専用 numbered DB（test171）を使う。
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import sharp from 'sharp';
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { createTestDb } from '../../../test/createTestApp';
import { acceptCollectedFile, completeFileSet } from './acceptCollectedFile';
import { fileSetDir, storedFileName } from './fileSetPaths';

const db = createTestDb('test171.db');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-accept-file-data-'));
const srcDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-accept-file-src-'));

const COLLECTED_AT = new Date('2026-09-23T00:00:00.000Z');

let platformId = 0;
let seq = 0;

async function createCollected(): Promise<number> {
  seq += 1;
  const externalId = `AF-${seq}`;
  const row = await db.collectedMetadata.create({
    data: {
      platformId,
      externalId,
      url: `https://example.test/${externalId}`,
      payload: JSON.stringify({ title: `採録-${externalId}`, creators: [], tagNames: [] }),
      missing: '[]',
      moduleVersion: 1,
      collectedAt: COLLECTED_AT
    },
    select: { id: true }
  });
  return row.id;
}

interface ManifestItemInput {
  bytes: number;
  sha256: string;
  name?: string;
}

/** 実際のバイト列から manifest の1件分を作る（size-mismatch / hash-mismatch のテストでは使わない） */
function manifestItemFor(buf: Buffer): ManifestItemInput {
  return { bytes: buf.length, sha256: crypto.createHash('sha256').update(buf).digest('hex') };
}

/** pending 束を1つ作り、ディレクトリも用意する */
async function createPendingSet(
  collectedId: number,
  kind: 'images' | 'text' | 'audio' | 'video' | 'other',
  items: ManifestItemInput[],
  names: (string | null)[] | null = null
): Promise<{ id: number; dir: string }> {
  const totalBytes = items.reduce((sum, item) => sum + BigInt(item.bytes), 0n);
  const row = await db.collectedFileSet.create({
    data: {
      collectedId,
      state: 'pending',
      kind,
      manifest: JSON.stringify(items),
      names: names === null ? null : JSON.stringify(names),
      fileCount: items.length,
      totalBytes,
      collectedAt: COLLECTED_AT
    },
    select: { id: true }
  });
  const dir = fileSetDir(dataDir, row.id);
  await fs.promises.mkdir(dir, { recursive: true });
  return { id: row.id, dir };
}

/** tusd が置いたことにするファイル。呼ぶたびに新しい一時パスへ書く */
async function writeSrc(buf: Buffer): Promise<string> {
  seq += 1;
  const p = path.join(srcDir, `src-${seq}`);
  await fs.promises.writeFile(p, buf);
  return p;
}

/** テスト用画像はコードで生成する（バイナリのフィクスチャをリポジトリに置かない） */
async function makePng(): Promise<Buffer> {
  return sharp({
    create: { width: 8, height: 8, channels: 3, background: { r: 10, g: 120, b: 200 } }
  })
    .png()
    .toBuffer();
}

async function makeJpeg(): Promise<Buffer> {
  return sharp({
    create: { width: 8, height: 8, channels: 3, background: { r: 200, g: 30, b: 10 } }
  })
    .jpeg()
    .toBuffer();
}

const SVG_BUF = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>');
const TEXT_BUF = Buffer.from('本文テキストです。\n第一行。\n');
/** 単独の継続バイト（0x80）。UTF-8 として不正 */
const INVALID_UTF8_BUF = Buffer.from([0x80, 0x81, 0x82]);
/** 正当な UTF-8 だが NUL を含む */
const NUL_TEXT_BUF = Buffer.concat([Buffer.from('a'), Buffer.from([0x00]), Buffer.from('b')]);

beforeEach(async () => {
  // collectedMetadata の cascade で collectedFileSet も消える
  await db.collectedMetadata.deleteMany();
  await db.platform.deleteMany();
  const platform = await db.platform.create({ data: { name: '実体ファイルテスト' } });
  platformId = platform.id;
});

afterAll(async () => {
  await db.$disconnect();
  fs.rmSync(dataDir, { recursive: true, force: true });
  fs.rmSync(srcDir, { recursive: true, force: true });
});

describe('acceptCollectedFile 正常系', () => {
  it('正しい png は 0001.png に置かれ、completed は false（2件束の1件目）', async () => {
    const collectedId = await createCollected();
    const png = await makePng();
    const other = manifestItemFor(await makeJpeg());
    const { id: setId, dir } = await createPendingSet(collectedId, 'images', [
      manifestItemFor(png),
      other
    ]);
    const srcPath = await writeSrc(png);

    const result = await acceptCollectedFile(db, dataDir, { setId, index: 0, srcPath });

    expect(result).toEqual({ outcome: 'accepted', completed: false });
    expect(fs.existsSync(path.join(dir, storedFileName(0, 'png')))).toBe(true);
    expect(fs.existsSync(srcPath)).toBe(false);
    expect((await db.collectedFileSet.findUniqueOrThrow({ where: { id: setId } })).state).toBe(
      'pending'
    );
  });

  it('audio: wav は 0001.wav に置かれ、判定不能なら bad-format で弾かれる', async () => {
    const collectedId = await createCollected();
    const wav = Buffer.concat([
      Buffer.from('RIFF'),
      Buffer.alloc(4),
      Buffer.from('WAVEfmt '),
      Buffer.alloc(32)
    ]);
    const junk = Buffer.from('これは音声ではありません'.repeat(4));
    const { id: setId, dir } = await createPendingSet(collectedId, 'audio', [
      manifestItemFor(wav),
      manifestItemFor(junk)
    ]);

    const ok = await acceptCollectedFile(db, dataDir, {
      setId,
      index: 0,
      srcPath: await writeSrc(wav)
    });
    const ng = await acceptCollectedFile(db, dataDir, {
      setId,
      index: 1,
      srcPath: await writeSrc(junk)
    });

    expect(ok).toEqual({ outcome: 'accepted', completed: false });
    expect(fs.existsSync(path.join(dir, storedFileName(0, 'wav')))).toBe(true);
    expect(ng).toEqual({ outcome: 'rejected', reason: 'bad-format' });
  });

  it('audio: head を超える ID3 タグの後ろが fLaC なら flac として置かれる', async () => {
    const collectedId = await createCollected();
    const tagSize = 6000;
    const syncsafe = Buffer.from([0, 0, (tagSize >> 7) & 0x7f, tagSize & 0x7f]);
    const flac = Buffer.concat([
      Buffer.from('ID3'),
      Buffer.from([4, 0, 0]),
      syncsafe,
      Buffer.alloc(tagSize),
      Buffer.from('fLaC'),
      Buffer.alloc(16)
    ]);
    const { id: setId, dir } = await createPendingSet(collectedId, 'audio', [
      manifestItemFor(flac)
    ]);

    const result = await acceptCollectedFile(db, dataDir, {
      setId,
      index: 0,
      srcPath: await writeSrc(flac)
    });

    expect(result).toEqual({ outcome: 'accepted', completed: true });
    expect(fs.existsSync(path.join(dir, storedFileName(0, 'flac')))).toBe(true);
  });

  it('video: mov（ftyp qt）は 0001.mov に置かれ、判定不能なら bad-format', async () => {
    const collectedId = await createCollected();
    const mov = Buffer.concat([
      Buffer.from([0, 0, 0, 0x14]),
      Buffer.from('ftypqt  '),
      Buffer.alloc(16)
    ]);
    const junk = Buffer.from('not a video file at all, really');
    const { id: setId, dir } = await createPendingSet(collectedId, 'video', [
      manifestItemFor(mov),
      manifestItemFor(junk)
    ]);

    const ok = await acceptCollectedFile(db, dataDir, {
      setId,
      index: 0,
      srcPath: await writeSrc(mov)
    });
    const ng = await acceptCollectedFile(db, dataDir, {
      setId,
      index: 1,
      srcPath: await writeSrc(junk)
    });

    expect(ok.outcome).toBe('accepted');
    expect(fs.existsSync(path.join(dir, storedFileName(0, 'mov')))).toBe(true);
    expect(ng).toEqual({ outcome: 'rejected', reason: 'bad-format' });
  });

  it('other: 中身は見ず（任意のバイト列でも）0001.bin で保存される', async () => {
    const collectedId = await createCollected();
    const anything = Buffer.from([0x00, 0xff, 0x10, 0x20, 0x30]);
    const { id: setId, dir } = await createPendingSet(collectedId, 'other', [
      manifestItemFor(anything)
    ]);

    const result = await acceptCollectedFile(db, dataDir, {
      setId,
      index: 0,
      srcPath: await writeSrc(anything)
    });

    expect(result).toEqual({ outcome: 'accepted', completed: true });
    expect(fs.existsSync(path.join(dir, storedFileName(0, 'bin')))).toBe(true);
  });

  it('other: names 列の名前に拡張子があればそれ（小文字。壁紙.ZIP → 0001.zip）を使う', async () => {
    const collectedId = await createCollected();
    const anything = Buffer.from('zip のつもりの何か');
    const { id: setId, dir } = await createPendingSet(
      collectedId,
      'other',
      [manifestItemFor(anything)],
      ['壁紙.ZIP']
    );

    await acceptCollectedFile(db, dataDir, { setId, index: 0, srcPath: await writeSrc(anything) });

    expect(fs.existsSync(path.join(dir, storedFileName(0, 'zip')))).toBe(true);
  });

  it('other: names に該当位置の名前が無い（null）・拡張子が取れない名前なら bin', async () => {
    const collectedId = await createCollected();
    const a = Buffer.from('a-content');
    const b = Buffer.from('b-content');
    const { id: setId, dir } = await createPendingSet(
      collectedId,
      'other',
      [manifestItemFor(a), manifestItemFor(b)],
      [null, 'README']
    );

    await acceptCollectedFile(db, dataDir, { setId, index: 0, srcPath: await writeSrc(a) });
    await acceptCollectedFile(db, dataDir, { setId, index: 1, srcPath: await writeSrc(b) });

    expect(fs.existsSync(path.join(dir, storedFileName(0, 'bin')))).toBe(true);
    expect(fs.existsSync(path.join(dir, storedFileName(1, 'bin')))).toBe(true);
  });

  it('同じ位置の再送（別拡張子）: 古いファイルは消え、新しい拡張子のものだけ残る', async () => {
    const collectedId = await createCollected();
    const jpeg = await makeJpeg();
    const { id: setId, dir } = await createPendingSet(collectedId, 'images', [
      manifestItemFor(jpeg)
    ]);
    // 位置0に古い形式の取り残しがある状態を作る（中身は問わない）
    await fs.promises.writeFile(path.join(dir, storedFileName(0, 'png')), 'stale');
    const srcPath = await writeSrc(jpeg);

    const result = await acceptCollectedFile(db, dataDir, { setId, index: 0, srcPath });

    expect(result).toEqual({ outcome: 'accepted', completed: true });
    const names = await fs.promises.readdir(dir);
    expect(names).toEqual([storedFileName(0, 'jpeg')]);
  });
});

describe('acceptCollectedFile images の psd / clip', () => {
  const layered = (head: Buffer) => Buffer.concat([head, Buffer.alloc(32, 1)]);
  const psdHead = (version: number) => {
    const b = Buffer.alloc(6);
    b.write('8BPS', 0, 'latin1');
    b.writeUInt16BE(version, 4);
    return b;
  };

  it.each([
    ['psd', layered(psdHead(1))],
    ['clip', layered(Buffer.from('CSFCHUNK', 'latin1'))]
  ] as const)('%s は 0001.%s に置かれる', async (ext, buf) => {
    const collectedId = await createCollected();
    const { id: setId, dir } = await createPendingSet(collectedId, 'images', [
      manifestItemFor(buf)
    ]);
    const srcPath = await writeSrc(buf);

    const result = await acceptCollectedFile(db, dataDir, { setId, index: 0, srcPath });

    expect(result).toEqual({ outcome: 'accepted', completed: true });
    expect(fs.existsSync(path.join(dir, storedFileName(0, ext)))).toBe(true);
  });

  it('PSB（版 2）は bad-format で拒否される', async () => {
    const collectedId = await createCollected();
    const buf = layered(psdHead(2));
    const { id: setId } = await createPendingSet(collectedId, 'images', [manifestItemFor(buf)]);
    const srcPath = await writeSrc(buf);

    const result = await acceptCollectedFile(db, dataDir, { setId, index: 0, srcPath });

    expect(result).toEqual({ outcome: 'rejected', reason: 'bad-format' });
  });

  it('64 MiB を超える png も psd も受理される（形式ごとの上限は持たない。疎ファイルで軽く確かめる）', async () => {
    const over = 64 * 1024 * 1024 + 1;
    const make = async (head: Buffer) => {
      const p = await writeSrc(head);
      await fs.promises.truncate(p, over);
      const hash = crypto.createHash('sha256');
      await new Promise<void>((resolve, reject) => {
        fs.createReadStream(p)
          .on('data', (c) => hash.update(c))
          .on('end', () => resolve())
          .on('error', reject);
      });
      return { p, item: { bytes: over, sha256: hash.digest('hex') } };
    };
    const collectedId = await createCollected();

    const png = await make(await makePng());
    const pngSet = await createPendingSet(collectedId, 'images', [png.item]);
    expect(
      await acceptCollectedFile(db, dataDir, { setId: pngSet.id, index: 0, srcPath: png.p })
    ).toEqual({ outcome: 'accepted', completed: true });

    const psd = await make(psdHead(1));
    const psdSet = await createPendingSet(await createCollected(), 'images', [psd.item]);
    expect(
      await acceptCollectedFile(db, dataDir, { setId: psdSet.id, index: 0, srcPath: psd.p })
    ).toEqual({ outcome: 'accepted', completed: true });
  }, 30000);
});

describe('acceptCollectedFile 拒否', () => {
  async function expectRejected(
    collectedId: number,
    kind: 'images' | 'text',
    items: ManifestItemInput[],
    index: number,
    srcBuf: Buffer,
    reason: string
  ) {
    const { id: setId, dir } = await createPendingSet(collectedId, kind, items);
    const srcPath = await writeSrc(srcBuf);

    const result = await acceptCollectedFile(db, dataDir, { setId, index, srcPath });

    expect(result).toEqual({ outcome: 'rejected', reason });
    expect(fs.existsSync(srcPath)).toBe(false);
    expect(fs.existsSync(path.join(dir, storedFileName(index, 'png')))).toBe(false);
    return setId;
  }

  it('size-mismatch: manifest の bytes と実サイズが違う', async () => {
    const collectedId = await createCollected();
    const png = await makePng();
    const wrong = { bytes: manifestItemFor(png).bytes + 1, sha256: manifestItemFor(png).sha256 };
    await expectRejected(collectedId, 'images', [wrong], 0, png, 'size-mismatch');
  });

  it('hash-mismatch: サイズは合うがハッシュが違う', async () => {
    const collectedId = await createCollected();
    const png = await makePng();
    const wrong = { bytes: manifestItemFor(png).bytes, sha256: 'f'.repeat(64) };
    await expectRejected(collectedId, 'images', [wrong], 0, png, 'hash-mismatch');
  });

  it('bad-format: images 束に text を送る', async () => {
    const collectedId = await createCollected();
    await expectRejected(
      collectedId,
      'images',
      [manifestItemFor(TEXT_BUF)],
      0,
      TEXT_BUF,
      'bad-format'
    );
  });

  it('bad-format: images 束に svg を送る（sniff できても拒否）', async () => {
    const collectedId = await createCollected();
    await expectRejected(
      collectedId,
      'images',
      [manifestItemFor(SVG_BUF)],
      0,
      SVG_BUF,
      'bad-format'
    );
  });

  it('bad-format: text 束に不正な UTF-8 を送る', async () => {
    const collectedId = await createCollected();
    await expectRejected(
      collectedId,
      'text',
      [manifestItemFor(INVALID_UTF8_BUF)],
      0,
      INVALID_UTF8_BUF,
      'bad-format'
    );
  });

  it('bad-format: text 束に NUL を含むデータを送る（UTF-8 としては正当）', async () => {
    const collectedId = await createCollected();
    await expectRejected(
      collectedId,
      'text',
      [manifestItemFor(NUL_TEXT_BUF)],
      0,
      NUL_TEXT_BUF,
      'bad-format'
    );
  });

  it('no-pending-set: 束が存在しない', async () => {
    const srcPath = await writeSrc(await makePng());
    const result = await acceptCollectedFile(db, dataDir, { setId: 999999, index: 0, srcPath });
    expect(result).toEqual({ outcome: 'rejected', reason: 'no-pending-set' });
    expect(fs.existsSync(srcPath)).toBe(false);
  });

  it('no-pending-set: 束が既に complete', async () => {
    const collectedId = await createCollected();
    const png = await makePng();
    const row = await db.collectedFileSet.create({
      data: {
        collectedId,
        state: 'complete',
        kind: 'images',
        manifest: JSON.stringify([manifestItemFor(png)]),
        fileCount: 1,
        totalBytes: BigInt(png.length),
        collectedAt: COLLECTED_AT,
        completedAt: COLLECTED_AT
      },
      select: { id: true }
    });
    const srcPath = await writeSrc(png);

    const result = await acceptCollectedFile(db, dataDir, {
      setId: row.id,
      index: 0,
      srcPath
    });

    expect(result).toEqual({ outcome: 'rejected', reason: 'no-pending-set' });
    expect(fs.existsSync(srcPath)).toBe(false);
  });

  it('bad-index: 範囲外の位置', async () => {
    const collectedId = await createCollected();
    const png = await makePng();
    const { id: setId } = await createPendingSet(collectedId, 'images', [manifestItemFor(png)]);
    const srcPath = await writeSrc(png);

    const result = await acceptCollectedFile(db, dataDir, { setId, index: 5, srcPath });

    expect(result).toEqual({ outcome: 'rejected', reason: 'bad-index' });
    expect(fs.existsSync(srcPath)).toBe(false);
  });
});

describe('束の完了', () => {
  it('最後の1件で completed: true になり、旧 complete が入れ替わる', async () => {
    const collectedId = await createCollected();
    // 旧 complete（別内容）を用意しておく
    const oldPng = await makePng();
    const oldComplete = await db.collectedFileSet.create({
      data: {
        collectedId,
        state: 'complete',
        kind: 'images',
        manifest: JSON.stringify([manifestItemFor(oldPng)]),
        fileCount: 1,
        totalBytes: BigInt(oldPng.length),
        collectedAt: COLLECTED_AT,
        completedAt: COLLECTED_AT
      },
      select: { id: true }
    });
    const oldDir = fileSetDir(dataDir, oldComplete.id);
    await fs.promises.mkdir(oldDir, { recursive: true });
    await fs.promises.writeFile(path.join(oldDir, storedFileName(0, 'png')), oldPng);

    const png1 = await makePng();
    const png2 = await makeJpeg();
    const { id: setId, dir } = await createPendingSet(collectedId, 'images', [
      manifestItemFor(png1),
      manifestItemFor(png2)
    ]);

    const first = await acceptCollectedFile(db, dataDir, {
      setId,
      index: 0,
      srcPath: await writeSrc(png1)
    });
    expect(first).toEqual({ outcome: 'accepted', completed: false });

    const second = await acceptCollectedFile(db, dataDir, {
      setId,
      index: 1,
      srcPath: await writeSrc(png2)
    });
    expect(second).toEqual({ outcome: 'accepted', completed: true });

    const row = await db.collectedFileSet.findUniqueOrThrow({ where: { id: setId } });
    expect(row.state).toBe('complete');
    expect(await db.collectedFileSet.findUnique({ where: { id: oldComplete.id } })).toBeNull();
    expect(fs.existsSync(oldDir)).toBe(false);
    expect(fs.existsSync(path.join(dir, storedFileName(0, 'png')))).toBe(true);
    expect(fs.existsSync(path.join(dir, storedFileName(1, 'jpeg')))).toBe(true);
  });
});

describe('completeFileSet の排他', () => {
  it('同時に2回呼んでも complete への遷移は1回だけ（片方が勝ち、片方は false）', async () => {
    const collectedId = await createCollected();
    const oldPng = await makePng();
    const oldComplete = await db.collectedFileSet.create({
      data: {
        collectedId,
        state: 'complete',
        kind: 'images',
        manifest: JSON.stringify([manifestItemFor(oldPng)]),
        fileCount: 1,
        totalBytes: BigInt(oldPng.length),
        collectedAt: COLLECTED_AT,
        completedAt: COLLECTED_AT
      },
      select: { id: true }
    });
    const oldDir = fileSetDir(dataDir, oldComplete.id);
    await fs.promises.mkdir(oldDir, { recursive: true });

    // 2件とも既に置かれている状態を直接作る（速さに頼らず「揃っている」状態から排他だけを見る）
    const { id: setId, dir } = await createPendingSet(collectedId, 'images', [
      { bytes: 1, sha256: 'a'.repeat(64) },
      { bytes: 1, sha256: 'b'.repeat(64) }
    ]);
    await fs.promises.writeFile(path.join(dir, storedFileName(0, 'png')), 'x');
    await fs.promises.writeFile(path.join(dir, storedFileName(1, 'png')), 'y');

    const [a, b] = await Promise.all([
      completeFileSet(db, dataDir, { id: setId, collectedId, kind: 'images' }),
      completeFileSet(db, dataDir, { id: setId, collectedId, kind: 'images' })
    ]);

    expect([a, b].sort()).toEqual([false, true]);
    const row = await db.collectedFileSet.findUniqueOrThrow({ where: { id: setId } });
    expect(row.state).toBe('complete');
    expect(await db.collectedFileSet.count({ where: { collectedId, state: 'complete' } })).toBe(1);
    expect(await db.collectedFileSet.findUnique({ where: { id: oldComplete.id } })).toBeNull();
    expect(fs.existsSync(oldDir)).toBe(false);
  });

  it('音声が完了しても、同じ採録の画像の complete は消えない（別の kind は残す）', async () => {
    const collectedId = await createCollected();
    const png = await makePng();
    const imagesComplete = await db.collectedFileSet.create({
      data: {
        collectedId,
        state: 'complete',
        kind: 'images',
        manifest: JSON.stringify([manifestItemFor(png)]),
        fileCount: 1,
        totalBytes: BigInt(png.length),
        collectedAt: COLLECTED_AT,
        completedAt: COLLECTED_AT
      },
      select: { id: true }
    });
    const imagesDir = fileSetDir(dataDir, imagesComplete.id);
    await fs.promises.mkdir(imagesDir, { recursive: true });
    await fs.promises.writeFile(path.join(imagesDir, storedFileName(0, 'png')), png);

    const wav = Buffer.concat([
      Buffer.from('RIFF'),
      Buffer.alloc(4),
      Buffer.from('WAVEfmt '),
      Buffer.alloc(8)
    ]);
    const { id: setId } = await createPendingSet(collectedId, 'audio', [manifestItemFor(wav)]);
    const result = await acceptCollectedFile(db, dataDir, {
      setId,
      index: 0,
      srcPath: await writeSrc(wav)
    });

    expect(result).toEqual({ outcome: 'accepted', completed: true });
    expect(
      await db.collectedFileSet.findUnique({ where: { id: imagesComplete.id } })
    ).not.toBeNull();
    expect(fs.existsSync(path.join(imagesDir, storedFileName(0, 'png')))).toBe(true);
    expect((await db.collectedFileSet.findUniqueOrThrow({ where: { id: setId } })).state).toBe(
      'complete'
    );
  });
});
