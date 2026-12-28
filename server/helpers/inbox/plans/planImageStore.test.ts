// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import type { ValidatedThumbnail } from '../collectedThumbnail';
import {
  planImageChanges,
  readPlanImage,
  removePlanImageDir,
  removePlanImageFile,
  removeStalePlanImages,
  savePlanImage
} from './planImageStore';

let dataDir: string;
beforeEach(() => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-plan-img-'));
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

describe('savePlanImage', () => {
  it('元のバイト列をそのまま保存し、data 相対パスと全桁の sha256 を返す', async () => {
    const v = img('a');
    const r = await savePlanImage(dataDir, 1, 'c1', 'p1', v);
    expect(r.path).toMatch(/^\.inbox\/plans\/[0-9a-f]{32}\/[0-9a-f]{16}-[0-9a-f]{12}\.png$/);
    expect(r.sha256).toBe(crypto.createHash('sha256').update(v.bytes).digest('hex'));
    expect(r.path).toContain(`-${r.sha256.slice(0, 12)}.`);
    expect(fs.readFileSync(abs(r.path))).toEqual(v.bytes);
  });

  it('同じ内容は同じパスで、2 回目は書かず mtime だけ新しくする', async () => {
    const a = await savePlanImage(dataDir, 1, 'c1', 'p1', img('a'));
    fs.utimesSync(abs(a.path), 1, 1);
    // 書き込み不可にしておく。書き直そうとすれば EACCES で落ちる
    fs.chmodSync(abs(a.path), 0o444);
    try {
      const b = await savePlanImage(dataDir, 1, 'c1', 'p1', img('a'));
      expect(b).toEqual(a);
      expect(fs.statSync(abs(a.path)).mtimeMs).toBeGreaterThan(1000);
    } finally {
      fs.chmodSync(abs(a.path), 0o644);
    }
  });

  it('違う内容・別プラン・別の支払先は別の場所', async () => {
    const a = await savePlanImage(dataDir, 1, 'c1', 'p1', img('a'));
    const b = await savePlanImage(dataDir, 1, 'c1', 'p1', img('b'));
    const c = await savePlanImage(dataDir, 1, 'c1', 'p2', img('a'));
    const d = await savePlanImage(dataDir, 1, 'c2', 'p1', img('a'));
    expect(new Set([a.path, b.path, c.path, d.path]).size).toBe(4);
  });

  it('パス区切りの入った ID でも保存先の外へ出ない', async () => {
    const r = await savePlanImage(dataDir, 1, '../../evil', '../../p', img('a'));
    expect(
      path.resolve(abs(r.path)).startsWith(path.join(dataDir, '.inbox', 'plans') + path.sep)
    ).toBe(true);
  });
});

describe('removeStalePlanImages', () => {
  it('同じプランの古いファイルだけ消し、keep と他のプランは残す', async () => {
    const old = await savePlanImage(dataDir, 1, 'c1', 'p1', img('old'));
    const keep = await savePlanImage(dataDir, 1, 'c1', 'p1', img('new'));
    const other = await savePlanImage(dataDir, 1, 'c1', 'p2', img('o'));
    await removeStalePlanImages(dataDir, 1, 'c1', 'p1', keep.path);
    expect(exists(old.path)).toBe(false);
    expect(exists(keep.path)).toBe(true);
    expect(exists(other.path)).toBe(true);
  });

  it('keepPath が null なら同じプランを全部消す', async () => {
    const a = await savePlanImage(dataDir, 1, 'c1', 'p1', img('a'));
    await removeStalePlanImages(dataDir, 1, 'c1', 'p1', null);
    expect(exists(a.path)).toBe(false);
  });

  it('保存先の外を指す keepPath は何も消さない', async () => {
    const a = await savePlanImage(dataDir, 1, 'c1', 'p1', img('a'));
    await removeStalePlanImages(dataDir, 1, 'c1', 'p1', '../../outside.png');
    expect(exists(a.path)).toBe(true);
  });

  it('ディレクトリが無くても失敗しない', async () => {
    await expect(removeStalePlanImages(dataDir, 1, 'none', 'p1', null)).resolves.toBeUndefined();
  });
});

describe('removePlanImageFile', () => {
  it('指したファイルだけ消し、無くても失敗しない', async () => {
    const a = await savePlanImage(dataDir, 1, 'c1', 'p1', img('a'));
    const b = await savePlanImage(dataDir, 1, 'c1', 'p1', img('b'));
    await removePlanImageFile(dataDir, a.path);
    await expect(removePlanImageFile(dataDir, a.path)).resolves.toBeUndefined();
    expect(exists(a.path)).toBe(false);
    expect(exists(b.path)).toBe(true);
  });

  it('保存先の外のファイルは実在しても消さない', async () => {
    fs.writeFileSync(abs('secret.txt'), 'x');
    await removePlanImageFile(dataDir, 'secret.txt');
    await removePlanImageFile(dataDir, '.inbox/plans/../../secret.txt');
    expect(exists('secret.txt')).toBe(true);
  });
});

describe('removePlanImageDir', () => {
  it('支払先のディレクトリを丸ごと消し、他は残す', async () => {
    const a = await savePlanImage(dataDir, 1, 'c1', 'p1', img('a'));
    const a2 = await savePlanImage(dataDir, 1, 'c1', 'p2', img('b'));
    const other = await savePlanImage(dataDir, 1, 'c2', 'p1', img('a'));
    await removePlanImageDir(dataDir, 1, 'c1');
    expect(exists(a.path)).toBe(false);
    expect(exists(a2.path)).toBe(false);
    expect(exists(other.path)).toBe(true);
  });

  it('無くても失敗しない', async () => {
    await expect(removePlanImageDir(dataDir, 1, 'none')).resolves.toBeUndefined();
  });
});

describe('readPlanImage', () => {
  it('保存したバイト列を読める', async () => {
    const v = img('a');
    const r = await savePlanImage(dataDir, 1, 'c1', 'p1', v);
    expect(await readPlanImage(dataDir, r.path)).toEqual(v.bytes);
  });

  it('無いファイルは null', async () => {
    expect(await readPlanImage(dataDir, '.inbox/plans/x/none.png')).toBeNull();
  });

  it('保存先の外を指すパスは、実在しても null', async () => {
    fs.writeFileSync(abs('secret.txt'), 'x');
    expect(await readPlanImage(dataDir, 'secret.txt')).toBeNull();
    expect(await readPlanImage(dataDir, '.inbox/plans/../../secret.txt')).toBeNull();
  });
});

describe('planImageChanges', () => {
  const saved = (id: string, p: string, sha: string) => ({
    planExternalId: id,
    path: p,
    sha256: sha
  });
  const row = (id: string, p: string | null, h: string | null) => ({
    planExternalId: id,
    imagePath: p,
    imageHash: h
  });

  it('新しい行は更新に入り、掃除するものは無い', () => {
    expect(planImageChanges([], [saved('p1', 'a.png', 'h1')])).toEqual({
      updates: [saved('p1', 'a.png', 'h1')],
      stale: []
    });
  });

  it('画像がまだ無い既存行も更新に入る', () => {
    const r = planImageChanges([row('p1', null, null)], [saved('p1', 'a.png', 'h1')]);
    expect(r.updates).toHaveLength(1);
    expect(r.stale).toEqual([]);
  });

  it('同じハッシュは何もしない', () => {
    const r = planImageChanges([row('p1', 'a.png', 'h1')], [saved('p1', 'a.png', 'h1')]);
    expect(r).toEqual({ updates: [], stale: [] });
  });

  it('ハッシュが違えば更新し、前のファイルを掃除に入れる', () => {
    const r = planImageChanges([row('p1', 'a.png', 'h1')], [saved('p1', 'b.png', 'h2')]);
    expect(r.updates).toEqual([saved('p1', 'b.png', 'h2')]);
    expect(r.stale).toEqual([{ planExternalId: 'p1', path: 'a.png' }]);
  });

  it('画像の無いプランは触らず前を残す', () => {
    const r = planImageChanges(
      [row('p1', 'a.png', 'h1'), row('p2', 'c.png', 'h3')],
      [saved('p2', 'c.png', 'h3')]
    );
    expect(r).toEqual({ updates: [], stale: [] });
  });
});
