// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'path';
import { createDb } from './prismaClient';
import type { PrismaClient } from './prismaClient';
import {
  parseLinkInputs,
  resolveLinks,
  syncCreatorLinks,
  syncPublisherLinks,
  loadCreatorLinks,
  loadPublisherLinks,
  type LinkRow
} from './entityLinks';
import { HttpError } from './HttpError';

// 専用 numbered DB（共有 test.db は platform_domains.domain の一意制約が
// 並列実行中の他テストと衝突するため使わない）
const testDbPath = path.resolve(__dirname, '../../prisma/test16.db');
const db = createDb(`file:${testDbPath}`);

const TEST_PREFIX = '__elink_test__';

async function cleanup() {
  await db.platform.deleteMany({ where: { name: { startsWith: TEST_PREFIX } } });
  await db.creator.deleteMany({ where: { name: { startsWith: TEST_PREFIX } } });
  await db.publisher.deleteMany({ where: { name: { startsWith: TEST_PREFIX } } });
}

beforeEach(cleanup);
afterEach(cleanup);

/** ドメイン付きのプラットフォームを作る */
async function createPlatform(name: string, domains: string[]) {
  return db.platform.create({
    data: {
      name: `${TEST_PREFIX}${name}`,
      type: 'purchase',
      domains: { create: domains.map((domain) => ({ domain })) }
    }
  });
}

function makeRow(url: string, overrides: Partial<LinkRow> = {}): LinkRow {
  return { id: 1, url, label: null, sortOrder: 0, platformId: null, ...overrides };
}

/** 投げられた HttpError を取り出す（status とメッセージを個別に検証するため） */
function catchHttpError(fn: () => unknown): HttpError {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(HttpError);
    return e as HttpError;
  }
  throw new Error('HttpError が投げられなかった');
}

describe('parseLinkInputs', () => {
  it('url を正規化し、省略された label / platformId は null になる', () => {
    const result = parseLinkInputs([{ url: 'example.com/works' }]);
    expect(result).toEqual([{ url: 'https://example.com/works', label: null, platformId: null }]);
  });

  it('label は trim され、空白だけなら null になる', () => {
    const result = parseLinkInputs([
      { url: 'https://example.net', label: '  お知らせ  ' },
      { url: 'https://example.org', label: '   ' }
    ]);
    expect(result[0].label).toBe('お知らせ');
    expect(result[1].label).toBeNull();
  });

  it('platformId の手動指定はそのまま保持する', () => {
    const result = parseLinkInputs([{ url: 'https://example.jp', platformId: 7 }]);
    expect(result[0].platformId).toBe(7);
  });

  it('空配列を受け付ける（全削除の意図を潰さない）', () => {
    expect(parseLinkInputs([])).toEqual([]);
  });

  it('http(s) でない URL は 400 で弾く', () => {
    const err = catchHttpError(() => parseLinkInputs([{ url: 'javascript:alert(1)' }]));
    expect(err.status).toBe(400);
    expect(err.message).toContain('http(s) の URL を入力してください');
  });

  it('空文字の URL は 400 で弾く', () => {
    expect(catchHttpError(() => parseLinkInputs([{ url: '   ' }])).status).toBe(400);
  });

  it('配列でない入力は 400 で弾く', () => {
    expect(catchHttpError(() => parseLinkInputs({ url: 'https://example.com' })).status).toBe(400);
    expect(catchHttpError(() => parseLinkInputs(undefined)).status).toBe(400);
  });

  it('platformId が 0 以下や小数なら 400 で弾く', () => {
    expect(
      catchHttpError(() => parseLinkInputs([{ url: 'https://example.com', platformId: 0 }])).status
    ).toBe(400);
    expect(
      catchHttpError(() => parseLinkInputs([{ url: 'https://example.com', platformId: 1.5 }]))
        .status
    ).toBe(400);
  });
});

describe('resolveLinks', () => {
  it('platformId の手動指定を最優先し resolvedBy=manual にする', async () => {
    const manual = await createPlatform('ストアA', ['example.com']);
    const other = await createPlatform('ストアB', ['example.net']);
    // URL のドメインは他方に一致するが、手動指定が勝つ
    const [link] = await resolveLinks(db, [
      makeRow('https://example.net/shop', { platformId: manual.id })
    ]);
    expect(link.platform).toEqual({ id: manual.id, name: manual.name, iconPath: null });
    expect(link.platform?.id).not.toBe(other.id);
    expect(link.resolvedBy).toBe('manual');
  });

  it('platformId が null なら URL のホスト名からドメイン解決する', async () => {
    const platform = await createPlatform('ストアA', ['example.com']);
    const [link] = await resolveLinks(db, [makeRow('https://example.com/works/1')]);
    expect(link.platform?.id).toBe(platform.id);
    expect(link.resolvedBy).toBe('domain');
  });

  it('サブドメインは親ドメインの登録へフォールバックする', async () => {
    const platform = await createPlatform('ストアA', ['example.net']);
    const [link] = await resolveLinks(db, [makeRow('https://creator.shop.example.net/')]);
    expect(link.platform?.id).toBe(platform.id);
    expect(link.resolvedBy).toBe('domain');
  });

  it('完全一致のドメインが親ドメインより優先される', async () => {
    const parent = await createPlatform('ストアA', ['example.org']);
    const child = await createPlatform('ストアB', ['blog.example.org']);
    const [link] = await resolveLinks(db, [makeRow('https://blog.example.org/entry')]);
    expect(link.platform?.id).toBe(child.id);
    expect(link.platform?.id).not.toBe(parent.id);
  });

  it('www. 付きで登録されていても、人ごとのサブドメインを引ける', async () => {
    const platform = await createPlatform('ストアA', ['www.example.net']);
    const [link] = await resolveLinks(db, [makeRow('https://creator.example.net/')]);
    expect(link.platform?.id).toBe(platform.id);
  });

  it('www. なしの登録は、www. 付きの登録より優先される', async () => {
    await createPlatform('ストアA', ['www.example.org']);
    const bare = await createPlatform('ストアB', ['example.org']);
    const [link] = await resolveLinks(db, [makeRow('https://creator.example.org/')]);
    expect(link.platform?.id).toBe(bare.id);
  });

  it('どのドメインにも一致しなければ platform は null / resolvedBy も null', async () => {
    await createPlatform('ストアA', ['example.com']);
    const [link] = await resolveLinks(db, [makeRow('https://example.jp/')]);
    expect(link.platform).toBeNull();
    expect(link.resolvedBy).toBeNull();
  });

  it('id / url / label / sortOrder を入力順のまま返す', async () => {
    const rows = [
      makeRow('https://example.com/a', { id: 11, label: '本店', sortOrder: 0 }),
      makeRow('https://example.jp/b', { id: 12, label: null, sortOrder: 1 })
    ];
    const links = await resolveLinks(db, rows);
    expect(links.map((l) => [l.id, l.url, l.label, l.sortOrder])).toEqual([
      [11, 'https://example.com/a', '本店', 0],
      [12, 'https://example.jp/b', null, 1]
    ]);
  });

  it('リンクが 0 件なら DB を引かずに空配列を返す', async () => {
    let queryCount = 0;
    const counted = countQueries(db, () => {
      queryCount += 1;
    });
    expect(await resolveLinks(counted, [])).toEqual([]);
    expect(queryCount).toBe(0);
  });

  it('リンクが何件でも platform_domains へのクエリは 1 回（N+1 にしない）', async () => {
    await createPlatform('ストアA', ['example.com']);
    let queryCount = 0;
    const counted = countQueries(db, () => {
      queryCount += 1;
    });
    const rows = Array.from({ length: 12 }, (_, i) =>
      makeRow(`https://sub${i}.example.com/p/${i}`, { id: i + 1, sortOrder: i })
    );
    const links = await resolveLinks(counted, rows);
    expect(links.every((l) => l.resolvedBy === 'domain')).toBe(true);
    expect(queryCount).toBe(1);
  });

  it('後からドメインを登録すると既存リンクが解決されるようになる（解決を焼き付けない）', async () => {
    const row = makeRow('https://example.jp/mypage');
    expect((await resolveLinks(db, [row]))[0].platform).toBeNull();
    const platform = await createPlatform('ストアC', ['example.jp']);
    const [after] = await resolveLinks(db, [row]);
    expect(after.platform?.id).toBe(platform.id);
    expect(after.resolvedBy).toBe('domain');
  });
});

/** platform_domains.findMany の呼び出し回数を数える薄いラッパ */
function countQueries(base: PrismaClient, onQuery: () => void): PrismaClient {
  return new Proxy(base, {
    get(target, prop, receiver) {
      if (prop === 'platformDomain') {
        const delegate = target.platformDomain;
        return {
          findMany: (args: Parameters<typeof delegate.findMany>[0]) => {
            onQuery();
            return delegate.findMany(args);
          }
        };
      }
      return Reflect.get(target, prop, receiver);
    }
  }) as PrismaClient;
}

describe('syncCreatorLinks / loadCreatorLinks', () => {
  async function createCreator(name: string) {
    return db.creator.create({ data: { name: `${TEST_PREFIX}${name}` } });
  }

  it('配列順に sortOrder を振って保存する', async () => {
    const creator = await createCreator('order');
    await syncCreatorLinks(db, creator.id, [
      { url: 'https://example.com/b', label: null, platformId: null },
      { url: 'https://example.net/a', label: 'サブ', platformId: null }
    ]);
    const links = (await loadCreatorLinks(db, [creator.id])).get(creator.id) ?? [];
    expect(links.map((l) => [l.url, l.sortOrder])).toEqual([
      ['https://example.com/b', 0],
      ['https://example.net/a', 1]
    ]);
  });

  it('既存リンクを全置換する（差分更新ではない）', async () => {
    const creator = await createCreator('replace');
    await syncCreatorLinks(db, creator.id, [
      { url: 'https://example.com/old', label: null, platformId: null }
    ]);
    await syncCreatorLinks(db, creator.id, [
      { url: 'https://example.net/new', label: null, platformId: null }
    ]);
    const links = (await loadCreatorLinks(db, [creator.id])).get(creator.id) ?? [];
    expect(links.map((l) => l.url)).toEqual(['https://example.net/new']);
  });

  it('空配列を渡すと全削除になる', async () => {
    const creator = await createCreator('clear');
    await syncCreatorLinks(db, creator.id, [
      { url: 'https://example.com/x', label: null, platformId: null }
    ]);
    await syncCreatorLinks(db, creator.id, []);
    expect((await loadCreatorLinks(db, [creator.id])).get(creator.id)).toEqual([]);
  });

  it('他のクリエイターのリンクは消さない', async () => {
    const [a, b] = await Promise.all([createCreator('keep_a'), createCreator('keep_b')]);
    await syncCreatorLinks(db, a.id, [
      { url: 'https://example.com/a', label: null, platformId: null }
    ]);
    await syncCreatorLinks(db, b.id, [
      { url: 'https://example.net/b', label: null, platformId: null }
    ]);
    await syncCreatorLinks(db, b.id, []);
    const map = await loadCreatorLinks(db, [a.id, b.id]);
    expect(map.get(a.id)?.map((l) => l.url)).toEqual(['https://example.com/a']);
    expect(map.get(b.id)).toEqual([]);
  });

  it('複数クリエイターのリンクを 1 回のクエリでまとめて解決する', async () => {
    const platform = await createPlatform('ストアA', ['example.com']);
    const [a, b] = await Promise.all([createCreator('bulk_a'), createCreator('bulk_b')]);
    await syncCreatorLinks(db, a.id, [
      { url: 'https://example.com/a', label: null, platformId: null }
    ]);
    await syncCreatorLinks(db, b.id, [
      { url: 'https://example.com/b', label: null, platformId: null }
    ]);
    let queryCount = 0;
    const counted = countQueries(db, () => {
      queryCount += 1;
    });
    const map = await loadCreatorLinks(counted, [a.id, b.id]);
    expect(map.get(a.id)?.[0].platform?.id).toBe(platform.id);
    expect(map.get(b.id)?.[0].platform?.id).toBe(platform.id);
    expect(queryCount).toBe(1);
  });

  it('リンクが 1 件も無いクリエイターは空配列になる', async () => {
    const creator = await createCreator('empty');
    expect((await loadCreatorLinks(db, [creator.id])).get(creator.id)).toEqual([]);
  });
});

describe('syncPublisherLinks / loadPublisherLinks', () => {
  it('配列順に保存し、解決済みの platform を返す', async () => {
    const platform = await createPlatform('ストアA', ['example.com']);
    const publisher = await db.publisher.create({ data: { name: `${TEST_PREFIX}pub` } });
    await syncPublisherLinks(db, publisher.id, [
      { url: 'https://example.com/circle', label: 'ショップ', platformId: null },
      { url: 'https://example.jp/blog', label: null, platformId: null }
    ]);
    const links = (await loadPublisherLinks(db, [publisher.id])).get(publisher.id) ?? [];
    expect(links.map((l) => [l.url, l.sortOrder, l.platform?.id ?? null])).toEqual([
      ['https://example.com/circle', 0, platform.id],
      ['https://example.jp/blog', 1, null]
    ]);
  });
});
