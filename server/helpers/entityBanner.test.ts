// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import sharp from 'sharp';
import { createHash } from 'crypto';
import path from 'path';
import os from 'os';
import fs from 'fs';
import { writeEntityBanner, removeEntityBanners } from './entityBanner';
import { HttpError } from './HttpError';
import { writeImageImport } from '../test/writeImageImport';

type Raster = 'png' | 'webp' | 'jpeg' | 'gif';

// テスト用画像はコードで生成する（バイナリのフィクスチャをリポジトリに置かない）
const makeRaster = (format: Raster, width: number, height = width, red = 200) => {
  const base = sharp({
    create: { width, height, channels: 3, background: { r: red, g: 30, b: 30 } }
  });
  if (format === 'png') return base.png().toBuffer();
  if (format === 'webp') return base.webp().toBuffer();
  if (format === 'jpeg') return base.jpeg().toBuffer();
  return base.gif().toBuffer();
};

const hash12 = (buf: Buffer) => createHash('sha256').update(buf).digest('hex').slice(0, 12);

describe('writeEntityBanner', () => {
  let dataDir: string;

  beforeEach(async () => {
    dataDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'ta-entity-banner-'));
  });

  afterEach(async () => {
    await fs.promises.rm(dataDir, { recursive: true, force: true });
  });

  it('1600px 以下の png はバイト列を変えずに banner-<hash>.png で保存する', async () => {
    const png = await makeRaster('png', 1200, 300);
    const bannerPath = await writeEntityBanner(dataDir, 'subscription-plans', 3, png);
    expect(bannerPath).toBe(`subscription-plans/3/banner-${hash12(png)}.png`);
    const saved = await fs.promises.readFile(path.join(dataDir, bannerPath));
    expect(saved.equals(png)).toBe(true);
  });

  it('1600px ちょうどは無加工（縮小の境界は「超えたら」）', async () => {
    const png = await makeRaster('png', 1600, 400);
    const bannerPath = await writeEntityBanner(dataDir, 'subscription-plans', 3, png);
    const saved = await fs.promises.readFile(path.join(dataDir, bannerPath));
    expect(saved.equals(png)).toBe(true);
  });

  it('既定では 1600px を超える画像も無加工（gif / webp / jpeg を含め拡張子もそのまま）', async () => {
    const [webp, jpeg, gif, tall] = await Promise.all([
      makeRaster('webp', 2000, 500),
      makeRaster('jpeg', 2000, 500),
      makeRaster('gif', 2000, 500),
      makeRaster('png', 800, 2000)
    ]);
    const paths = await Promise.all([
      writeEntityBanner(dataDir, 'subscription-plans', 1, webp),
      writeEntityBanner(dataDir, 'subscription-plans', 2, jpeg),
      writeEntityBanner(dataDir, 'subscription-plans', 5, gif),
      writeEntityBanner(dataDir, 'subscription-plans', 4, tall)
    ]);
    const srcs = [webp, jpeg, gif, tall];
    const exts = ['webp', 'jpeg', 'gif', 'png'];
    for (const [i, p] of paths.entries()) {
      expect(path.basename(p)).toBe(`banner-${hash12(srcs[i])}.${exts[i]}`);
      expect((await fs.promises.readFile(path.join(dataDir, p))).equals(srcs[i])).toBe(true);
    }
  });

  it('縮小を有効にすると同じ形式のまま長辺 1600px に縮小する（縦長は高さ、gif は gif のまま）', async () => {
    await writeImageImport(dataDir, { resize: { enabled: true, maxSize: 1600 } }, 'banner');
    const [webp, tall, gif] = await Promise.all([
      makeRaster('webp', 2000, 500),
      makeRaster('png', 800, 2000),
      makeRaster('gif', 2000, 500)
    ]);
    const webpPath = await writeEntityBanner(dataDir, 'subscription-plans', 1, webp);
    const tallPath = await writeEntityBanner(dataDir, 'subscription-plans', 4, tall);
    const gifPath = await writeEntityBanner(dataDir, 'subscription-plans', 5, gif);
    expect(gifPath).toMatch(/\.gif$/);
    const read = async (p: string) =>
      sharp(await fs.promises.readFile(path.join(dataDir, p))).metadata();
    const [w, t, g] = await Promise.all([read(webpPath), read(tallPath), read(gifPath)]);
    expect([w.format, w.width, w.height]).toEqual(['webp', 1600, 400]);
    expect([t.width, t.height]).toEqual([640, 1600]);
    expect([g.format, g.width, g.height]).toEqual(['gif', 1600, 400]);
  });

  it('縮小するとハッシュは縮小後（書き出すバイト列）から取る', async () => {
    await writeImageImport(dataDir, { resize: { enabled: true, maxSize: 1600 } }, 'banner');
    const webp = await makeRaster('webp', 2400, 600);
    const bannerPath = await writeEntityBanner(dataDir, 'subscription-plans', 7, webp);
    const saved = await fs.promises.readFile(path.join(dataDir, bannerPath));
    expect(path.basename(bannerPath)).toBe(`banner-${hash12(saved)}.webp`);
    expect(hash12(saved)).not.toBe(hash12(webp));
  });

  it('WebP 化を有効にすると拡張子が webp になる / SVG は設定に関係なく拒否する', async () => {
    await writeImageImport(dataDir, { webp: { enabled: true, quality: 60 } }, 'banner');
    const png = await sharp(Buffer.alloc(300 * 300 * 3, 7), {
      raw: { width: 300, height: 300, channels: 3 }
    })
      .png({ compressionLevel: 0 })
      .toBuffer();
    const bannerPath = await writeEntityBanner(dataDir, 'subscription-plans', 11, png);
    expect(bannerPath).toMatch(/\.webp$/);
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 2"/>');
    await expect(writeEntityBanner(dataDir, 'subscription-plans', 12, svg)).rejects.toThrow(
      HttpError
    );
  });

  it('同じ内容なら同じ名前、違う内容なら違う名前になる', async () => {
    const [a, b] = await Promise.all([
      makeRaster('png', 400, 100, 200),
      makeRaster('png', 400, 100, 40)
    ]);
    const first = await writeEntityBanner(dataDir, 'subscription-plans', 8, a);
    const again = await writeEntityBanner(dataDir, 'subscription-plans', 8, Buffer.from(a));
    const other = await writeEntityBanner(dataDir, 'subscription-plans', 8, b);
    expect(again).toBe(first);
    expect(other).not.toBe(first);
  });

  it('古いバナーはここでは消さない（DB 更新後に呼び出し側が消す）', async () => {
    const [a, b] = await Promise.all([
      makeRaster('png', 400, 100, 200),
      makeRaster('png', 400, 100, 40)
    ]);
    await writeEntityBanner(dataDir, 'subscription-plans', 9, a);
    await writeEntityBanner(dataDir, 'subscription-plans', 9, b);
    const files = await fs.promises.readdir(path.join(dataDir, 'subscription-plans', '9'));
    expect(files).toHaveLength(2);
  });

  it('SVG は専用の文言で拒否する', async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 2"/>');
    const err = await writeEntityBanner(dataDir, 'subscription-plans', 10, svg).catch((e) => e);
    expect(err).toBeInstanceOf(HttpError);
    expect((err as HttpError).status).toBe(400);
    expect((err as HttpError).message).toContain('SVG');
    // ディレクトリも作らない（拒否したものが痕跡を残さない）
    await expect(fs.promises.readdir(path.join(dataDir, 'subscription-plans'))).rejects.toThrow();
  });

  it('形式を判定できない入力は 400 にする', async () => {
    const err = await writeEntityBanner(
      dataDir,
      'subscription-plans',
      11,
      Buffer.from('fake image')
    ).catch((e) => e);
    expect(err).toBeInstanceOf(HttpError);
    expect((err as HttpError).status).toBe(400);
    expect((err as HttpError).message).toContain('対応していない画像形式');
  });

  it('壊れた画像（マジックバイトだけ png）は 400 にする', async () => {
    const broken = Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      Buffer.from('not really a png')
    ]);
    await expect(writeEntityBanner(dataDir, 'subscription-plans', 12, broken)).rejects.toThrow(
      HttpError
    );
  });

  it('空の Buffer は 400 にする', async () => {
    const err = await writeEntityBanner(dataDir, 'subscription-plans', 13, Buffer.alloc(0)).catch(
      (e) => e
    );
    expect(err).toBeInstanceOf(HttpError);
    expect((err as HttpError).status).toBe(400);
  });

  it('Buffer でない入力は 400 にする（express.raw は本文が空だと {} を渡す）', async () => {
    const notBuffer = {} as unknown as Buffer;
    const err = await writeEntityBanner(dataDir, 'subscription-plans', 14, notBuffer).catch(
      (e) => e
    );
    expect(err).toBeInstanceOf(HttpError);
    expect((err as HttpError).status).toBe(400);
  });
});

describe('removeEntityBanners', () => {
  let dataDir: string;
  const planDir = () => path.join(dataDir, 'subscription-plans', '3');

  beforeEach(async () => {
    dataDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'ta-entity-banner-'));
  });

  afterEach(async () => {
    await fs.promises.rm(dataDir, { recursive: true, force: true });
  });

  it('keep（data 相対パス）以外の banner* だけを消す', async () => {
    const [a, b] = await Promise.all([
      makeRaster('png', 400, 100, 200),
      makeRaster('png', 400, 100, 40)
    ]);
    const oldPath = await writeEntityBanner(dataDir, 'subscription-plans', 3, a);
    const newPath = await writeEntityBanner(dataDir, 'subscription-plans', 3, b);

    await removeEntityBanners(dataDir, 'subscription-plans', 3, { keep: newPath });

    expect(await fs.promises.readdir(planDir())).toEqual([path.basename(newPath)]);
    await expect(fs.promises.access(path.join(dataDir, oldPath))).rejects.toThrow();
  });

  it('keep はファイル名だけでも一致する', async () => {
    const [a, b] = await Promise.all([
      makeRaster('png', 400, 100, 200),
      makeRaster('webp', 400, 100, 40)
    ]);
    await writeEntityBanner(dataDir, 'subscription-plans', 3, a);
    const keepPath = await writeEntityBanner(dataDir, 'subscription-plans', 3, b);

    await removeEntityBanners(dataDir, 'subscription-plans', 3, {
      keep: path.basename(keepPath)
    });

    expect(await fs.promises.readdir(planDir())).toEqual([path.basename(keepPath)]);
  });

  it('keep 指定時は banner で始まらないファイルには触らない', async () => {
    const a = await makeRaster('png', 400, 100);
    await writeEntityBanner(dataDir, 'subscription-plans', 3, a);
    await fs.promises.writeFile(path.join(planDir(), 'icon.png'), 'x');

    await removeEntityBanners(dataDir, 'subscription-plans', 3, { keep: 'banner-none.png' });

    expect(await fs.promises.readdir(planDir())).toEqual(['icon.png']);
  });

  it('keep 未指定ならディレクトリごと消す', async () => {
    const a = await makeRaster('png', 400, 100);
    await writeEntityBanner(dataDir, 'subscription-plans', 3, a);

    await removeEntityBanners(dataDir, 'subscription-plans', 3);

    await expect(fs.promises.access(planDir())).rejects.toThrow();
    // 兄弟（他のエンティティ）のディレクトリは巻き込まない
    await writeEntityBanner(dataDir, 'subscription-plans', 4, a);
    await removeEntityBanners(dataDir, 'subscription-plans', 3);
    expect(await fs.promises.readdir(path.join(dataDir, 'subscription-plans', '4'))).toHaveLength(
      1
    );
  });

  it('存在しないディレクトリでも投げない（keep の有無どちらでも）', async () => {
    await expect(removeEntityBanners(dataDir, 'subscription-plans', 99)).resolves.toBeUndefined();
    await expect(
      removeEntityBanners(dataDir, 'subscription-plans', 99, { keep: 'banner-x.png' })
    ).resolves.toBeUndefined();
  });
});
