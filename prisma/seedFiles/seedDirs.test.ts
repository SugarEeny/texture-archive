import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  SEED_MARKER_FILE,
  canWriteContentDir,
  listSeedDirs,
  readSeedMarker,
  removeSeedDirs,
  writeSeedMarker
} from './seedDirs';

let dataDir: string;
const contents = () => path.join(dataDir, 'contents');
const mk = (...segs: string[]) => {
  const dir = path.join(contents(), ...segs);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'a.txt'), 'x');
  return dir;
};

beforeEach(() => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'seed-dirs-'));
});
afterEach(() => {
  fs.rmSync(dataDir, { recursive: true, force: true });
});

describe('マーカーの読み書き', () => {
  it('書いたものを読める', async () => {
    const dir = mk('other', '5');
    await writeSeedMarker(dir, 5, 2);
    expect(await readSeedMarker(dir)).toEqual({
      generator: 'ta-seed-files',
      version: 2,
      contentId: 5
    });
  });

  it('壊れた JSON・形の違うものは null', async () => {
    const dir = mk('other', '6');
    fs.writeFileSync(path.join(dir, SEED_MARKER_FILE), '{broken');
    expect(await readSeedMarker(dir)).toBeNull();
    fs.writeFileSync(path.join(dir, SEED_MARKER_FILE), JSON.stringify({ generator: 'other' }));
    expect(await readSeedMarker(dir)).toBeNull();
  });
});

describe('listSeedDirs / removeSeedDirs', () => {
  it('種別/owner/id と other/id の目印付きだけを列挙する', async () => {
    const a = mk('purchase', '3', '10');
    const b = mk('other', '11');
    mk('purchase', '3', '12');
    await writeSeedMarker(a, 10, 1);
    await writeSeedMarker(b, 11, 1);
    const found = await listSeedDirs(dataDir);
    expect(found.map((d) => d.contentId).sort()).toEqual([10, 11]);
  });

  it('統合後の置き方 contents/{id} の目印付きも列挙する（古い置き方と混ざっていても両方）', async () => {
    const flat = mk('30');
    const legacy = mk('purchase', '3', '31');
    mk('32');
    await writeSeedMarker(flat, 30, 1);
    await writeSeedMarker(legacy, 31, 1);
    const found = await listSeedDirs(dataDir);
    expect(found.map((d) => d.contentId).sort()).toEqual([30, 31]);
  });

  it('contents/{id} の中は潜らない（利用者の作品フォルダの中身を読み歩かない）', async () => {
    // 作品フォルダの中に、古い置き方の深さで目印付きのフォルダがあっても拾わない
    const nested = mk('40', 'sub', '41');
    await writeSeedMarker(nested, 41, 1);
    expect(await listSeedDirs(dataDir)).toEqual([]);
  });

  it('古い置き方を片付けて空になった親（持ち主・種類）も消し、中身の残る親と contents は残す', async () => {
    const lone = mk('subscription', '7', '60');
    const shared = mk('purchase', '3', '61');
    const kept = mk('purchase', '3', '62');
    await writeSeedMarker(lone, 60, 1);
    await writeSeedMarker(shared, 61, 1);
    await removeSeedDirs(dataDir);
    expect(fs.existsSync(path.join(contents(), 'subscription'))).toBe(false);
    expect(fs.existsSync(kept)).toBe(true);
    expect(fs.existsSync(contents())).toBe(true);
  });

  it('contents/{id} の目印付きは消え、目印の無いものは残る', async () => {
    const seeded = mk('50');
    const plain = mk('51');
    await writeSeedMarker(seeded, 50, 1);
    expect(await removeSeedDirs(dataDir)).toEqual([50]);
    expect(fs.existsSync(seeded)).toBe(false);
    expect(fs.existsSync(plain)).toBe(true);
  });

  it('目印付きだけ消え、消した id を返す。目印の無いものは残る', async () => {
    const seeded = mk('purchase', '3', '10');
    const plain = mk('purchase', '3', '12');
    const other = mk('other', '13');
    await writeSeedMarker(seeded, 10, 1);
    await writeSeedMarker(other, 13, 1);
    const removed = await removeSeedDirs(dataDir);
    expect(removed.sort()).toEqual([10, 13]);
    expect(fs.existsSync(seeded)).toBe(false);
    expect(fs.existsSync(other)).toBe(false);
    expect(fs.existsSync(plain)).toBe(true);
  });

  it('contentId がディレクトリ名と食い違うものは残す', async () => {
    const dir = mk('other', '20');
    await writeSeedMarker(dir, 21, 1);
    expect(await removeSeedDirs(dataDir)).toEqual([]);
    expect(fs.existsSync(dir)).toBe(true);
  });

  it('壊れた JSON は残す', async () => {
    const dir = mk('other', '30');
    fs.writeFileSync(path.join(dir, SEED_MARKER_FILE), 'not json');
    expect(await removeSeedDirs(dataDir)).toEqual([]);
    expect(fs.existsSync(dir)).toBe(true);
  });

  it('シンボリックリンクはたどらず、リンク先も消さない', async () => {
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'seed-outside-'));
    try {
      fs.writeFileSync(path.join(outside, 'keep.txt'), 'x');
      await writeSeedMarker(outside, 40, 1);
      fs.mkdirSync(path.join(contents(), 'other'), { recursive: true });
      fs.symlinkSync(outside, path.join(contents(), 'other', '40'));
      expect(await removeSeedDirs(dataDir)).toEqual([]);
      expect(fs.existsSync(path.join(outside, 'keep.txt'))).toBe(true);
    } finally {
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });

  it('contents が無くても空を返す', async () => {
    expect(await removeSeedDirs(dataDir)).toEqual([]);
  });
});

describe('canWriteContentDir', () => {
  it('未作成なら true', async () => {
    expect(await canWriteContentDir(path.join(contents(), 'other', '50'))).toBe(true);
  });

  it('目印付きなら true', async () => {
    const dir = mk('other', '51');
    await writeSeedMarker(dir, 51, 1);
    expect(await canWriteContentDir(dir)).toBe(true);
  });

  it('目印の無い既存ディレクトリなら false', async () => {
    expect(await canWriteContentDir(mk('other', '52'))).toBe(false);
  });
});
