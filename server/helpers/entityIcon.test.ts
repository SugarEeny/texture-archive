// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import sharp from 'sharp';
import { createHash } from 'crypto';
import path from 'path';
import os from 'os';
import fs from 'fs';
import {
  sniffImageFormat,
  sanitizeSvg,
  iconContentType,
  resolveIconAbsolutePath,
  saveEntityIcon,
  removeEntityIcons
} from './entityIcon';
import { HttpError } from './HttpError';
import { writeImageImport } from '../test/writeImageImport';

// テスト用画像はコードで生成する（バイナリのフィクスチャをリポジトリに置かない）
const makeRaster = (format: 'png' | 'webp' | 'jpeg' | 'gif', size = 32) => {
  const base = sharp({
    create: { width: size, height: size, channels: 3, background: { r: 200, g: 30, b: 30 } }
  });
  if (format === 'png') return base.png().toBuffer();
  if (format === 'webp') return base.webp().toBuffer();
  if (format === 'jpeg') return base.jpeg().toBuffer();
  return base.gif().toBuffer();
};

// ファイル名のハッシュは「書き出すバイト列」の sha256 先頭 12 桁（期待値はテスト側で独立に計算する）
const hash12 = (data: Buffer) => createHash('sha256').update(data).digest('hex').slice(0, 12);
const iconPathPattern = (kind: string, id: number, ext: string) =>
  new RegExp(`^${kind}/${id}/icon-[0-9a-f]{12}\\.${ext}$`);

describe('sniffImageFormat', () => {
  it('png / webp / jpeg / gif をマジックバイトで判定する', async () => {
    const [png, webp, jpeg, gif] = await Promise.all([
      makeRaster('png'),
      makeRaster('webp'),
      makeRaster('jpeg'),
      makeRaster('gif')
    ]);
    expect(sniffImageFormat(png)).toBe('png');
    expect(sniffImageFormat(webp)).toBe('webp');
    expect(sniffImageFormat(jpeg)).toBe('jpeg');
    expect(sniffImageFormat(gif)).toBe('gif');
  });

  it('svg は先頭の BOM / 空白 / XML 宣言 / コメント / DOCTYPE を読み飛ばして判定する', () => {
    expect(sniffImageFormat(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBe('svg');
    expect(sniffImageFormat(Buffer.from('﻿  \n<svg viewBox="0 0 1 1"></svg>'))).toBe('svg');
    expect(sniffImageFormat(Buffer.from('<?xml version="1.0"?>\n<svg></svg>'))).toBe('svg');
    expect(sniffImageFormat(Buffer.from('<!-- icon --><svg></svg>'))).toBe('svg');
    expect(
      sniffImageFormat(Buffer.from('<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" ""><svg/>'))
    ).toBe('svg');
    // 大文字表記の SVG も受け付ける
    expect(sniffImageFormat(Buffer.from('<SVG></SVG>'))).toBe('svg');
  });

  it('画像でないバイト列 / 空バッファは null を返す', () => {
    expect(sniffImageFormat(Buffer.from('fake image data'))).toBeNull();
    expect(sniffImageFormat(Buffer.alloc(0))).toBeNull();
    // RIFF ではあるが WEBP ではない（WAV）
    const wav = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WAVE')]);
    expect(sniffImageFormat(wav)).toBeNull();
    // <svg で始まらない XML
    expect(sniffImageFormat(Buffer.from('<?xml version="1.0"?><html></html>'))).toBeNull();
  });
});

describe('sanitizeSvg', () => {
  it('正常な描画要素・属性は残す', () => {
    const out = sanitizeSvg(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">' +
        '<title>アイコン</title>' +
        '<g transform="translate(1,2)" opacity="0.5">' +
        '<path d="M0 0H24V24H0z" fill="#fff" stroke-width="2"/>' +
        '<circle cx="5" cy="5" r="3"/>' +
        '</g></svg>'
    );
    expect(out).not.toBeNull();
    expect(out).toContain('viewBox="0 0 24 24"');
    expect(out).toContain('<path');
    expect(out).toContain('d="M0 0H24V24H0z"');
    expect(out).toContain('fill="#fff"');
    expect(out).toContain('stroke-width="2"');
    expect(out).toContain('<circle');
    expect(out).toContain('cx="5"');
    expect(out).toContain('transform="translate(1,2)"');
    expect(out).toContain('<title>アイコン</title>');
    expect(out).toContain('xmlns="http://www.w3.org/2000/svg"');
  });

  it('script / foreignObject / handler 要素を中身ごと除去する', () => {
    const out = sanitizeSvg(
      '<svg xmlns="http://www.w3.org/2000/svg">' +
        '<script>alert(1)</script>' +
        '<foreignObject><body xmlns="http://www.w3.org/1999/xhtml">' +
        '<img src="x" onerror="alert(2)"/></body></foreignObject>' +
        '<handler type="text/javascript">alert(3)</handler>' +
        '<path d="m0 0"/></svg>'
    );
    expect(out).not.toBeNull();
    expect(out).not.toMatch(/script/i);
    expect(out).not.toMatch(/foreignObject/i);
    expect(out).not.toMatch(/handler/i);
    expect(out).not.toContain('alert');
    expect(out).toContain('<path');
  });

  it('on* イベント属性を除去する', () => {
    const out = sanitizeSvg(
      '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)">' +
        '<rect width="1" height="1" onclick="alert(2)" onmouseover="alert(3)"/></svg>'
    );
    expect(out).not.toBeNull();
    expect(out).not.toMatch(/onload|onclick|onmouseover/i);
    expect(out).not.toContain('alert');
    expect(out).toContain('<rect');
    expect(out).toContain('width="1"');
  });

  it('javascript: / 外部 URL の href・xlink:href を除去し、同一文書の #参照 は残す', () => {
    const out = sanitizeSvg(
      '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">' +
        '<defs><path id="p" d="m0 0"/></defs>' +
        '<a href="javascript:alert(1)"><rect width="1" height="1"/></a>' +
        '<use xlink:href="https://example.com/evil.svg#a"/>' +
        '<use xlink:href="#p"/>' +
        '<image href="https://example.com/tracker.png" width="1" height="1"/>' +
        '</svg>'
    );
    expect(out).not.toBeNull();
    expect(out).not.toContain('javascript:');
    expect(out).not.toContain('example.com');
    expect(out).toContain('#p');
  });

  it('style 属性は残すが expression( と外部 url( は落とす', () => {
    const out = sanitizeSvg(
      '<svg xmlns="http://www.w3.org/2000/svg">' +
        '<rect style="fill:red;width:expression(alert(1))" width="1" height="1"/>' +
        '<rect style="fill:url(https://example.com/x.svg#g)" width="1" height="1"/>' +
        '<rect style="fill:blue;stroke:green" width="1" height="1"/>' +
        '</svg>'
    );
    expect(out).not.toBeNull();
    expect(out).not.toContain('expression(');
    expect(out).not.toContain('example.com');
    expect(out).toContain('fill:blue');
    expect(out).toContain('stroke:green');
  });

  it('DOCTYPE / 外部エンティティ（XXE）を含む SVG は受け付けない', () => {
    const xxe =
      '<!DOCTYPE svg [<!ENTITY xxe SYSTEM "file:///etc/passwd">]>' +
      '<svg xmlns="http://www.w3.org/2000/svg"><text>&xxe;</text></svg>';
    expect(sanitizeSvg(xxe)).toBeNull();
  });

  it('通常の DOCTYPE 宣言は落として本体だけを残す', () => {
    const out = sanitizeSvg(
      '<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" ' +
        '"http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">' +
        '<svg xmlns="http://www.w3.org/2000/svg"><path d="m0 0"/></svg>'
    );
    expect(out).not.toBeNull();
    expect(out).not.toContain('DOCTYPE');
    expect(out).toContain('<path');
  });

  it('svg ルートが無い / パースできない入力は null を返す', () => {
    expect(sanitizeSvg('hello world')).toBeNull();
    expect(sanitizeSvg('<html><body>x</body></html>')).toBeNull();
    expect(sanitizeSvg('')).toBeNull();
  });

  it('xmlns が無い SVG には SVG 名前空間を補う', () => {
    const out = sanitizeSvg('<svg viewBox="0 0 8 8"><path d="m0 0"/></svg>');
    expect(out).toContain('xmlns="http://www.w3.org/2000/svg"');
  });

  it('テキストと属性値のエスケープを壊さない', () => {
    const out = sanitizeSvg(
      '<svg xmlns="http://www.w3.org/2000/svg"><title>A &amp; B &lt;x&gt;</title></svg>'
    );
    expect(out).toContain('A &amp; B &lt;x&gt;');
  });
});

describe('iconContentType', () => {
  it('拡張子から Content-Type を決める', () => {
    expect(iconContentType('platforms/1/icon.svg')).toBe('image/svg+xml');
    expect(iconContentType('platforms/1/icon.png')).toBe('image/png');
    expect(iconContentType('publishers/2/icon.webp')).toBe('image/webp');
    expect(iconContentType('creators/3/icon.jpeg')).toBe('image/jpeg');
    expect(iconContentType('creators/3/icon.jpg')).toBe('image/jpeg');
    expect(iconContentType('creators/4/icon.gif')).toBe('image/gif');
    // 大文字拡張子も同じ扱い
    expect(iconContentType('creators/5/icon.PNG')).toBe('image/png');
  });

  it('未知の拡張子は octet-stream にフォールバックする', () => {
    expect(iconContentType('creators/6/icon.bmp')).toBe('application/octet-stream');
    expect(iconContentType('creators/6/icon')).toBe('application/octet-stream');
  });
});

describe('resolveIconAbsolutePath', () => {
  it('data 相対パスを絶対パスへ解決する', () => {
    expect(resolveIconAbsolutePath('/data', 'platforms/12/icon.png')).toBe(
      path.join('/data', 'platforms/12/icon.png')
    );
  });

  it('データディレクトリの外に出るパスは拒否する', () => {
    // iconPath は DB 由来なので、書き換えられていても外へ出さない
    expect(() => resolveIconAbsolutePath('/data', '../secrets/id_rsa')).toThrow();
    expect(() => resolveIconAbsolutePath('/data', 'platforms/../../etc/passwd')).toThrow();
    expect(() => resolveIconAbsolutePath('/data', '/etc/passwd')).toThrow();
  });
});

describe('saveEntityIcon', () => {
  let dataDir: string;

  beforeEach(async () => {
    dataDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'ta-entity-icon-'));
  });

  afterEach(async () => {
    await fs.promises.rm(dataDir, { recursive: true, force: true });
  });

  it('512px 以下のラスタ画像は完全に無加工で、内容ハッシュ入りの名前（icon-<12桁>.png）で保存する', async () => {
    const png = await makeRaster('png', 128);
    const iconPath = await saveEntityIcon(dataDir, 'platforms', 12, png);
    expect(iconPath).toMatch(iconPathPattern('platforms', 12, 'png'));
    const saved = await fs.promises.readFile(path.join(dataDir, iconPath));
    expect(saved.equals(png)).toBe(true);
    // ハッシュは書き出したバイト列から取る
    expect(path.basename(iconPath)).toBe(`icon-${hash12(saved)}.png`);
  });

  it('webp / jpeg / gif も形式を維持したまま無加工で保存する', async () => {
    const [webp, jpeg, gif] = await Promise.all([
      makeRaster('webp', 64),
      makeRaster('jpeg', 64),
      makeRaster('gif', 64)
    ]);
    const webpPath = await saveEntityIcon(dataDir, 'publishers', 1, webp);
    const jpegPath = await saveEntityIcon(dataDir, 'publishers', 2, jpeg);
    const gifPath = await saveEntityIcon(dataDir, 'publishers', 3, gif);
    expect(webpPath).toMatch(iconPathPattern('publishers', 1, 'webp'));
    expect(jpegPath).toMatch(iconPathPattern('publishers', 2, 'jpeg'));
    expect(gifPath).toMatch(iconPathPattern('publishers', 3, 'gif'));
    const savedWebp = await fs.promises.readFile(path.join(dataDir, webpPath));
    expect(savedWebp.equals(webp)).toBe(true);
  });

  it('既定では 512px を超えても完全に無加工で、ハッシュも元のバイト列から取る', async () => {
    const [png, gif] = await Promise.all([makeRaster('png', 900), makeRaster('gif', 700)]);
    const pngPath = await saveEntityIcon(dataDir, 'creators', 7, png);
    const gifPath = await saveEntityIcon(dataDir, 'creators', 8, gif);
    expect(pngPath).toBe(`creators/7/icon-${hash12(png)}.png`);
    expect(gifPath).toBe(`creators/8/icon-${hash12(gif)}.gif`);
    expect((await fs.promises.readFile(path.join(dataDir, pngPath))).equals(png)).toBe(true);
    expect((await fs.promises.readFile(path.join(dataDir, gifPath))).equals(gif)).toBe(true);
  });

  it('縮小を有効にすると同じ形式のまま上限に縮小し、gif も gif のまま', async () => {
    await writeImageImport(dataDir, { resize: { enabled: true, maxSize: 512 } });
    const [png, gif] = await Promise.all([makeRaster('png', 900), makeRaster('gif', 700)]);
    const pngPath = await saveEntityIcon(dataDir, 'creators', 7, png);
    const gifPath = await saveEntityIcon(dataDir, 'creators', 8, gif);
    expect(pngPath).toMatch(iconPathPattern('creators', 7, 'png'));
    expect(gifPath).toMatch(iconPathPattern('creators', 8, 'gif'));
    const saved = await fs.promises.readFile(path.join(dataDir, pngPath));
    const meta = await sharp(saved).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(['png', 512, 512]);
    expect(path.basename(pngPath)).toBe(`icon-${hash12(saved)}.png`);
    expect(hash12(saved)).not.toBe(hash12(png));
    const gifMeta = await sharp(await fs.promises.readFile(path.join(dataDir, gifPath))).metadata();
    expect([gifMeta.format, gifMeta.width]).toEqual(['gif', 512]);
  });

  it('WebP 化を有効にすると拡張子が webp になる', async () => {
    await writeImageImport(dataDir, { webp: { enabled: true, quality: 60 } });
    // 写真のように圧縮の余地がある画像（単色だと WebP が元以上になり元のまま残る）
    const png = await sharp(Buffer.alloc(300 * 300 * 3, 7), {
      raw: { width: 300, height: 300, channels: 3 }
    })
      .png({ compressionLevel: 0 })
      .toBuffer();
    const iconPath = await saveEntityIcon(dataDir, 'creators', 9, png);
    expect(iconPath).toMatch(iconPathPattern('creators', 9, 'webp'));
    const meta = await sharp(await fs.promises.readFile(path.join(dataDir, iconPath))).metadata();
    expect(meta.format).toBe('webp');
  });

  it('svg は縮小・WebP 化を有効にしてもサニタイズだけ行う', async () => {
    await writeImageImport(dataDir, {
      resize: { enabled: true, maxSize: 64 },
      webp: { enabled: true, quality: 60 }
    });
    const svg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="2048"><path d="M0 0H24V24H0z"/></svg>'
    );
    const iconPath = await saveEntityIcon(dataDir, 'platforms', 11, svg);
    expect(iconPath).toMatch(iconPathPattern('platforms', 11, 'svg'));
  });

  it('svg はラスタ化せずサニタイズしてベクタのまま保存する（ハッシュはサニタイズ後のバイト列から）', async () => {
    const svg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="2048">' +
        '<script>alert(1)</script><path d="M0 0H24V24H0z"/></svg>'
    );
    const iconPath = await saveEntityIcon(dataDir, 'platforms', 5, svg);
    expect(iconPath).toMatch(iconPathPattern('platforms', 5, 'svg'));
    const savedBuf = await fs.promises.readFile(path.join(dataDir, iconPath));
    const saved = savedBuf.toString('utf8');
    expect(saved).toContain('<path');
    expect(saved).not.toContain('script');
    // 2048 幅でもラスタ化・縮小はしない（ベクタなので上限の対象外）
    expect(saved).toContain('width="2048"');
    expect(path.basename(iconPath)).toBe(`icon-${hash12(savedBuf)}.svg`);
    // 元の入力（script 入り）のハッシュではない
    expect(hash12(svg)).not.toBe(hash12(savedBuf));
  });

  it('サニタイズ後に同じ内容になる svg は同じ名前になる', async () => {
    const clean = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M0 0H24V24H0z"/></svg>'
    );
    const dirty = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">' +
        '<script>alert(1)</script><path d="M0 0H24V24H0z"/></svg>'
    );
    const a = await saveEntityIcon(dataDir, 'platforms', 6, clean);
    const b = await saveEntityIcon(dataDir, 'platforms', 6, dirty);
    expect(b).toBe(a);
  });

  it('同じ内容なら同じ名前、違う内容なら違う名前になる', async () => {
    const [a, b] = await Promise.all([makeRaster('png', 64), makeRaster('png', 65)]);
    const first = await saveEntityIcon(dataDir, 'publishers', 4, a);
    const again = await saveEntityIcon(dataDir, 'publishers', 4, Buffer.from(a));
    const other = await saveEntityIcon(dataDir, 'publishers', 4, b);
    expect(again).toBe(first);
    expect(other).not.toBe(first);
    // 同じ名前への再保存ではファイルが増えない
    expect(await fs.promises.readdir(path.join(dataDir, 'publishers', '4'))).toHaveLength(2);
  });

  it('形式を判定できない入力は例外を投げる', async () => {
    await expect(
      saveEntityIcon(dataDir, 'platforms', 9, Buffer.from('fake image'))
    ).rejects.toThrow(HttpError);
  });

  it('SVG のサニタイズに失敗する入力は例外を投げる', async () => {
    const xxe = Buffer.from(
      '<!DOCTYPE svg [<!ENTITY x SYSTEM "file:///etc/passwd">]>' +
        '<svg xmlns="http://www.w3.org/2000/svg"><text>&x;</text></svg>'
    );
    await expect(saveEntityIcon(dataDir, 'platforms', 10, xxe)).rejects.toThrow(HttpError);
  });

  it('古いアイコンはここでは消さない（DB 更新後に呼び出し側が消す）', async () => {
    const [png, webp] = await Promise.all([makeRaster('png', 32), makeRaster('webp', 32)]);
    const first = await saveEntityIcon(dataDir, 'platforms', 3, png);
    const second = await saveEntityIcon(dataDir, 'platforms', 3, webp);
    expect(second).toMatch(iconPathPattern('platforms', 3, 'webp'));
    const files = await fs.promises.readdir(path.join(dataDir, 'platforms', '3'));
    expect(files.sort()).toEqual([path.basename(first), path.basename(second)].sort());
  });

  it('従来の固定名（icon.png）も消さない', async () => {
    const dir = path.join(dataDir, 'platforms', '3');
    await fs.promises.mkdir(dir, { recursive: true });
    await fs.promises.writeFile(path.join(dir, 'icon.png'), 'legacy');
    await saveEntityIcon(dataDir, 'platforms', 3, await makeRaster('png', 32));
    expect(await fs.promises.readdir(dir)).toContain('icon.png');
  });
});

describe('removeEntityIcons', () => {
  let dataDir: string;
  const iconDir = (id = 3) => path.join(dataDir, 'platforms', String(id));

  beforeEach(async () => {
    dataDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'ta-entity-icon-rm-'));
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await fs.promises.rm(dataDir, { recursive: true, force: true });
  });

  it('keep（data 相対パス）以外の icon* だけを消す（固定名の icon.png も対象）', async () => {
    const [a, b] = await Promise.all([makeRaster('png', 32), makeRaster('png', 33)]);
    const oldPath = await saveEntityIcon(dataDir, 'platforms', 3, a);
    const newPath = await saveEntityIcon(dataDir, 'platforms', 3, b);
    await fs.promises.writeFile(path.join(iconDir(), 'icon.png'), 'legacy');
    await fs.promises.writeFile(path.join(iconDir(), 'icon.webp'), 'legacy');

    await removeEntityIcons(dataDir, 'platforms', 3, { keep: newPath });

    expect(await fs.promises.readdir(iconDir())).toEqual([path.basename(newPath)]);
    await expect(fs.promises.access(path.join(dataDir, oldPath))).rejects.toThrow();
  });

  it('keep はファイル名だけでも一致する', async () => {
    const [a, b] = await Promise.all([makeRaster('png', 32), makeRaster('webp', 32)]);
    await saveEntityIcon(dataDir, 'platforms', 3, a);
    const keepPath = await saveEntityIcon(dataDir, 'platforms', 3, b);

    await removeEntityIcons(dataDir, 'platforms', 3, { keep: path.basename(keepPath) });

    expect(await fs.promises.readdir(iconDir())).toEqual([path.basename(keepPath)]);
  });

  it('keep が固定名（icon.png）なら、それは残してハッシュ入りの方を消す', async () => {
    const a = await makeRaster('png', 32);
    const hashed = await saveEntityIcon(dataDir, 'platforms', 3, a);
    await fs.promises.writeFile(path.join(iconDir(), 'icon.png'), 'legacy');

    await removeEntityIcons(dataDir, 'platforms', 3, { keep: 'platforms/3/icon.png' });

    expect(await fs.promises.readdir(iconDir())).toEqual(['icon.png']);
    await expect(fs.promises.access(path.join(dataDir, hashed))).rejects.toThrow();
  });

  it('icon で始まらないファイルには触らない', async () => {
    const a = await makeRaster('png', 32);
    const keepPath = await saveEntityIcon(dataDir, 'platforms', 3, a);
    await fs.promises.writeFile(path.join(iconDir(), 'note.txt'), 'x');
    await fs.promises.writeFile(path.join(iconDir(), 'banner-abc.png'), 'x');

    await removeEntityIcons(dataDir, 'platforms', 3, { keep: keepPath });

    expect((await fs.promises.readdir(iconDir())).sort()).toEqual(
      ['banner-abc.png', 'note.txt', path.basename(keepPath)].sort()
    );
  });

  it('keep 未指定なら icon* を全部消す（他のファイル・他のエンティティは残す）', async () => {
    const a = await makeRaster('png', 32);
    await saveEntityIcon(dataDir, 'platforms', 3, a);
    await fs.promises.writeFile(path.join(iconDir(), 'icon.png'), 'legacy');
    await fs.promises.writeFile(path.join(iconDir(), 'note.txt'), 'x');
    await saveEntityIcon(dataDir, 'platforms', 4, a);

    await removeEntityIcons(dataDir, 'platforms', 3);

    expect(await fs.promises.readdir(iconDir())).toEqual(['note.txt']);
    expect(await fs.promises.readdir(iconDir(4))).toHaveLength(1);
  });

  it('存在しないディレクトリでも投げない（keep の有無どちらでも）', async () => {
    await expect(removeEntityIcons(dataDir, 'platforms', 99)).resolves.toBeUndefined();
    await expect(
      removeEntityIcons(dataDir, 'platforms', 99, { keep: 'platforms/99/icon-x.png' })
    ).resolves.toBeUndefined();
  });

  it('1 件の削除に失敗しても投げない（古いファイルが残るだけ）', async () => {
    const [a, b] = await Promise.all([makeRaster('png', 32), makeRaster('png', 33)]);
    await saveEntityIcon(dataDir, 'platforms', 3, a);
    const newPath = await saveEntityIcon(dataDir, 'platforms', 3, b);
    vi.spyOn(fs.promises, 'unlink').mockRejectedValue(new Error('EPERM'));

    await expect(
      removeEntityIcons(dataDir, 'platforms', 3, { keep: newPath })
    ).resolves.toBeUndefined();
    expect(await fs.promises.readdir(iconDir())).toHaveLength(2);
  });
});
