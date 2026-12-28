// @vitest-environment node
/**
 * 購入の持ち主（サークル / 作者）の解決。**書き手を 1 つに絞り、必ず片方だけ null の組を返す**
 * 規則の単体テスト。creator / publisher を作るので専用 numbered DB（test252）を使う。
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { createTestDb } from '../../test/createTestApp';
import { HttpError } from '../HttpError';
import { hasOwnerRef, purchaseOwnerCreateSchema, resolvePurchaseOwner } from './purchaseOwner';

const db = createTestDb('test252.db');

beforeEach(async () => {
  await db.contentPurchase.deleteMany();
  await db.content.deleteMany();
  await db.publisher.deleteMany();
  await db.creator.deleteMany();
});

afterAll(async () => {
  await db.$disconnect();
});

async function statusOf(fn: () => Promise<unknown>): Promise<number> {
  return fn().then(
    () => 200,
    (e: unknown) => (e instanceof HttpError ? e.status : -1)
  );
}

describe('hasOwnerRef', () => {
  it('id か空でない名前があれば「指定あり」', () => {
    expect(hasOwnerRef({ id: 3 })).toBe(true);
    expect(hasOwnerRef({ id: null, name: 'A' })).toBe(true);
  });
  it('未指定・空白だけの名前・id も名前も無いものは「指定なし」', () => {
    expect(hasOwnerRef(undefined)).toBe(false);
    expect(hasOwnerRef({})).toBe(false);
    expect(hasOwnerRef({ id: null, name: '  ' })).toBe(false);
  });
});

describe('resolvePurchaseOwner', () => {
  it('サークルだけ指定 → { publisherId, authorId: null }', async () => {
    const pub = await db.publisher.create({ data: { name: 'P' } });
    expect(await resolvePurchaseOwner({ publisher: { id: pub.id } }, db)).toEqual({
      publisherId: pub.id,
      authorId: null
    });
  });

  it('作者だけ指定 → { publisherId: null, authorId }。名前なら作者を作る', async () => {
    const r = await resolvePurchaseOwner({ author: { name: '個人作者' } }, db);
    expect(r.publisherId).toBeNull();
    const creator = await db.creator.findUniqueOrThrow({ where: { id: r.authorId! } });
    expect(creator.name).toBe('個人作者');
  });

  it('両方指定 → 400（マスタは作らない）', async () => {
    const status = await statusOf(() =>
      resolvePurchaseOwner({ publisher: { name: 'P' }, author: { name: 'A' } }, db)
    );
    expect(status).toBe(400);
    expect(await db.publisher.count()).toBe(0);
    expect(await db.creator.count()).toBe(0);
  });

  it('どちらも無い → 400', async () => {
    expect(await statusOf(() => resolvePurchaseOwner({}, db))).toBe(400);
    expect(await statusOf(() => resolvePurchaseOwner({ publisher: { name: ' ' } }, db))).toBe(400);
  });
});

describe('purchaseOwnerCreateSchema', () => {
  it('ちょうど 1 つなら通り、両方・どちらも無しは弾く', () => {
    expect(purchaseOwnerCreateSchema.safeParse({ publisher: { name: 'P' } }).success).toBe(true);
    expect(purchaseOwnerCreateSchema.safeParse({ author: { id: 1 } }).success).toBe(true);
    expect(
      purchaseOwnerCreateSchema.safeParse({ publisher: { name: 'P' }, author: { id: 1 } }).success
    ).toBe(false);
    expect(purchaseOwnerCreateSchema.safeParse({}).success).toBe(false);
  });
});
