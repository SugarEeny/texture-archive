// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import type { ValidatedThumbnail } from '../collectedThumbnail';
import {
  createProfileImageStore,
  readProfileImage,
  removeProfileImageDir,
  removeStaleProfileImages,
  saveProfileImage
} from './profileImageStore';

let dataDir: string;
beforeEach(() => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-profile-img-'));
});
afterEach(() => {
  fs.rmSync(dataDir, { recursive: true, force: true });
});

const img = (seed: string, format: ValidatedThumbnail['format'] = 'png'): ValidatedThumbnail => ({
  bytes: Buffer.from(`bytes-${seed}`),
  format
});
const abs = (rel: string) => path.join(dataDir, rel);
const exists = (rel: string) => fs.existsSync(abs(rel));

describe('saveProfileImage', () => {
  it('元のバイト列をそのまま保存し、data 相対パスと全桁の sha256 を返す', async () => {
    const v = img('a');
    const r = await saveProfileImage(dataDir, 1, 'c1', 'icon', v);
    expect(r.path).toMatch(/^\.inbox\/creator-profiles\/[0-9a-f]{32}\/icon-[0-9a-f]{12}\.png$/);
    expect(r.sha256).toBe(crypto.createHash('sha256').update(v.bytes).digest('hex'));
    expect(r.path).toContain(`icon-${r.sha256.slice(0, 12)}`);
    expect(fs.readFileSync(abs(r.path))).toEqual(v.bytes);
  });

  it('同じ内容は同じパスで、2 回目は書かず mtime だけ新しくする', async () => {
    const a = await saveProfileImage(dataDir, 1, 'c1', 'icon', img('a'));
    fs.utimesSync(abs(a.path), 1, 1);
    // 書き込み不可にしておく。書き直そうとすれば EACCES で落ちる
    fs.chmodSync(abs(a.path), 0o444);
    try {
      const b = await saveProfileImage(dataDir, 1, 'c1', 'icon', img('a'));
      expect(b).toEqual(a);
      expect(fs.statSync(abs(a.path)).mtimeMs).toBeGreaterThan(1000);
    } finally {
      fs.chmodSync(abs(a.path), 0o644);
    }
  });

  it('違う内容は別名、slot や externalId が違えば別の場所', async () => {
    const a = await saveProfileImage(dataDir, 1, 'c1', 'icon', img('a'));
    const b = await saveProfileImage(dataDir, 1, 'c1', 'icon', img('b'));
    const c = await saveProfileImage(dataDir, 1, 'c1', 'cover', img('a'));
    const d = await saveProfileImage(dataDir, 1, 'c2', 'icon', img('a'));
    expect(new Set([a.path, b.path, c.path, d.path]).size).toBe(4);
  });

  it('externalId にパス区切りが入っていても保存先の外へ出ない', async () => {
    const r = await saveProfileImage(dataDir, 1, '../../evil', 'icon', img('a'));
    expect(
      path
        .resolve(abs(r.path))
        .startsWith(path.join(dataDir, '.inbox', 'creator-profiles') + path.sep)
    ).toBe(true);
  });
});

describe('removeStaleProfileImages', () => {
  it('同じ slot の古いファイルだけ消し、keep と他の slot は残す', async () => {
    const old = await saveProfileImage(dataDir, 1, 'c1', 'icon', img('old'));
    const keep = await saveProfileImage(dataDir, 1, 'c1', 'icon', img('new'));
    const cover = await saveProfileImage(dataDir, 1, 'c1', 'cover', img('cv'));
    await removeStaleProfileImages(dataDir, 1, 'c1', 'icon', keep.path);
    expect(exists(old.path)).toBe(false);
    expect(exists(keep.path)).toBe(true);
    expect(exists(cover.path)).toBe(true);
  });

  it('keepPath が null なら同じ slot を全部消す', async () => {
    const a = await saveProfileImage(dataDir, 1, 'c1', 'icon', img('a'));
    await removeStaleProfileImages(dataDir, 1, 'c1', 'icon', null);
    expect(exists(a.path)).toBe(false);
  });

  it('保存先の外を指す keepPath は何も消さない', async () => {
    const a = await saveProfileImage(dataDir, 1, 'c1', 'icon', img('a'));
    await removeStaleProfileImages(dataDir, 1, 'c1', 'icon', '../../outside.png');
    expect(exists(a.path)).toBe(true);
  });

  it('ディレクトリが無くても失敗しない（ENOENT 無視）', async () => {
    await expect(
      removeStaleProfileImages(dataDir, 1, 'none', 'icon', null)
    ).resolves.toBeUndefined();
  });
});

describe('removeProfileImageDir', () => {
  it('行のディレクトリを丸ごと消し、他の行は残す', async () => {
    const a = await saveProfileImage(dataDir, 1, 'c1', 'icon', img('a'));
    const a2 = await saveProfileImage(dataDir, 1, 'c1', 'cover', img('b'));
    const other = await saveProfileImage(dataDir, 1, 'c2', 'icon', img('a'));
    await removeProfileImageDir(dataDir, 1, 'c1');
    expect(exists(a.path)).toBe(false);
    expect(exists(a2.path)).toBe(false);
    expect(exists(other.path)).toBe(true);
  });

  it('無くても失敗しない', async () => {
    await expect(removeProfileImageDir(dataDir, 1, 'none')).resolves.toBeUndefined();
  });
});

describe('readProfileImage', () => {
  it('保存したバイト列を読める', async () => {
    const v = img('a');
    const r = await saveProfileImage(dataDir, 1, 'c1', 'icon', v);
    expect(await readProfileImage(dataDir, r.path)).toEqual(v.bytes);
  });

  it('無いファイルは null', async () => {
    expect(await readProfileImage(dataDir, '.inbox/creator-profiles/x/icon-none.png')).toBeNull();
  });

  it('保存先の外を指すパスは、実在しても null', async () => {
    fs.writeFileSync(abs('secret.txt'), 'x');
    expect(await readProfileImage(dataDir, 'secret.txt')).toBeNull();
    expect(await readProfileImage(dataDir, '.inbox/creator-profiles/../../secret.txt')).toBeNull();
  });
});

describe('createProfileImageStore', () => {
  it('ルートを分けたストアは、互いの画像を読まない・掃除しない', async () => {
    // パブリッシャーのプロフィール（§21）がクリエイターの置き場と混ざらないことを固定する
    const other = createProfileImageStore('.inbox/other-profiles');
    const mine = await other.save(dataDir, 1, 'c1', 'icon', img('a'));
    const creator = await saveProfileImage(dataDir, 1, 'c1', 'icon', img('a'));

    expect(mine.path).toMatch(/^\.inbox\/other-profiles\//);
    expect(await other.read(dataDir, creator.path)).toBeNull();
    expect(await readProfileImage(dataDir, mine.path)).toBeNull();

    await other.removeDir(dataDir, 1, 'c1');
    expect(exists(mine.path)).toBe(false);
    expect(exists(creator.path)).toBe(true);
  });
});
