// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'path';
import os from 'os';
import fs from 'fs';
import { cleanupEntityIcons } from './cleanupEntityIcons';

let dataDir: string;

beforeEach(async () => {
  dataDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'ta-cleanup-icons-'));
});

afterEach(async () => {
  await fs.promises.rm(dataDir, { recursive: true, force: true });
});

/** data 相対パスにファイルを置く */
function put(rel: string, body = 'x'): void {
  const abs = path.join(dataDir, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, body);
}

const exists = (rel: string) => fs.existsSync(path.join(dataDir, rel));

/** 参照されているパスの集合で判定する */
const refs =
  (...paths: string[]) =>
  async (p: string) =>
    paths.includes(p);

describe('cleanupEntityIcons', () => {
  it('自分のディレクトリの参照されていないアイコンを消し、空になったディレクトリも消す', async () => {
    put('publishers/5/icon-aaa.png');
    put('publishers/5/icon.png');
    await cleanupEntityIcons(dataDir, {
      kind: 'publishers',
      ownerId: 5,
      released: [],
      isReferenced: refs()
    });
    expect(exists('publishers/5')).toBe(false);
  });

  it('参照されているアイコンは残す', async () => {
    put('publishers/5/icon-aaa.png');
    put('publishers/5/icon-bbb.png');
    await cleanupEntityIcons(dataDir, {
      kind: 'publishers',
      ownerId: 5,
      released: [],
      isReferenced: refs('publishers/5/icon-bbb.png')
    });
    expect(fs.readdirSync(path.join(dataDir, 'publishers/5'))).toEqual(['icon-bbb.png']);
  });

  it('統合で引き継いだ別ディレクトリの画像も、手放したら消す', async () => {
    // 統合では残す側が消える側の iconPath を文字列のまま引き継ぐので、画像は別の id のディレクトリにある
    put('publishers/3/icon-ccc.png');
    await cleanupEntityIcons(dataDir, {
      kind: 'publishers',
      ownerId: 5,
      released: ['publishers/3/icon-ccc.png'],
      isReferenced: refs()
    });
    expect(exists('publishers/3')).toBe(false);
  });

  it('手放した画像でも、ほかの行が参照していれば残す', async () => {
    put('publishers/3/icon-ccc.png');
    await cleanupEntityIcons(dataDir, {
      kind: 'publishers',
      ownerId: 5,
      released: ['publishers/3/icon-ccc.png'],
      isReferenced: refs('publishers/3/icon-ccc.png')
    });
    expect(exists('publishers/3/icon-ccc.png')).toBe(true);
  });

  it('アイコン以外のファイルには触らず、ディレクトリも残す', async () => {
    put('publishers/5/icon-aaa.png');
    put('publishers/5/note.txt');
    await cleanupEntityIcons(dataDir, {
      kind: 'publishers',
      ownerId: 5,
      released: [],
      isReferenced: refs()
    });
    expect(fs.readdirSync(path.join(dataDir, 'publishers/5'))).toEqual(['note.txt']);
  });

  it('種別のディレクトリの外・アイコン以外を指す released は無視する', async () => {
    put('creators/3/icon-ddd.png');
    put('publishers/3/banner-eee.png');
    put('outside.png');
    await cleanupEntityIcons(dataDir, {
      kind: 'publishers',
      ownerId: 5,
      released: [
        'creators/3/icon-ddd.png',
        'publishers/3/banner-eee.png',
        '../outside.png',
        'publishers/../outside.png',
        '/icons/test.png',
        null
      ],
      isReferenced: refs()
    });
    expect(exists('creators/3/icon-ddd.png')).toBe(true);
    expect(exists('publishers/3/banner-eee.png')).toBe(true);
    expect(exists('outside.png')).toBe(true);
  });

  it('prefix を変えると、その頭のファイルだけを対象にする（クリエイターのカバー）', async () => {
    put('creator-covers/5/banner-aaa.png');
    put('creator-covers/5/icon-bbb.png');
    put('creator-covers/3/banner-ccc.png');
    await cleanupEntityIcons(dataDir, {
      kind: 'creator-covers',
      prefix: 'banner',
      ownerId: 5,
      released: ['creator-covers/3/banner-ccc.png'],
      isReferenced: refs()
    });
    expect(fs.readdirSync(path.join(dataDir, 'creator-covers/5'))).toEqual(['icon-bbb.png']);
    expect(exists('creator-covers/3')).toBe(false);
  });

  it('ディレクトリもファイルも無くても投げない', async () => {
    await expect(
      cleanupEntityIcons(dataDir, {
        kind: 'publishers',
        ownerId: 5,
        released: ['publishers/3/icon-zzz.png'],
        isReferenced: refs()
      })
    ).resolves.toBeUndefined();
  });

  it('参照の確認に失敗したファイルは消さない', async () => {
    put('publishers/5/icon-aaa.png');
    await cleanupEntityIcons(dataDir, {
      kind: 'publishers',
      ownerId: 5,
      released: [],
      isReferenced: async () => {
        throw new Error('db down');
      }
    });
    expect(exists('publishers/5/icon-aaa.png')).toBe(true);
  });
});
