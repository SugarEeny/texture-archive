// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import * as fs from 'fs';
import os from 'os';
import path from 'path';
import { createTestDb } from '../../../test/createTestApp';
import type { KindChangeBody } from '../../../routes/contents/kindChangeTypes';
import { applyKindChange } from './applyKindChange';

// content 系を無条件 deleteMany するため専用 numbered DB（test255）を使う
const db = createTestDb('test255.db');
let dataDir: string;
let buyId: number;
let subId: number;
let snsId: number;

const make = async (title: string, over: Record<string, unknown> = {}): Promise<number> =>
  (await db.content.create({ data: { title, contentTypeId: 'manga', ...over } })).id;

const run = (id: number, body: KindChangeBody) => applyKindChange(db, dataDir, id, body);

async function expectError(p: Promise<unknown>, status: number, message: string) {
  await expect(p).rejects.toMatchObject({ status, message });
}

beforeEach(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-kind-'));
  await db.priceRecord.deleteMany();
  await db.contentPurchase.deleteMany();
  await db.contentSubscription.deleteMany();
  await db.contentSocialMedia.deleteMany();
  await db.contentCreatorAssignment.deleteMany();
  await db.content.updateMany({ data: { fileSourceContentId: null } });
  await db.content.deleteMany();
  await db.subscriptionPlan.deleteMany();
  await db.platform.deleteMany();
  await db.publisher.deleteMany();
  await db.creator.deleteMany();
  await db.contentType.upsert({
    where: { id: 'manga' },
    create: { id: 'manga', name: '漫画' },
    update: {}
  });
  await db.creatorType.upsert({
    where: { id: 'author' },
    create: { id: 'author', name: '作者' },
    update: {}
  });
  buyId = (await db.platform.create({ data: { name: 'DLsite', type: 'purchase' } })).id;
  subId = (await db.platform.create({ data: { name: 'Patreon', type: 'subscription' } })).id;
  snsId = (await db.platform.create({ data: { name: 'X', type: 'social_media' } })).id;
});
afterEach(() => fs.rmSync(dataDir, { recursive: true, force: true }));
afterAll(async () => {
  await db.$disconnect();
});

describe('applyKindChange', () => {
  it('購入（サークル）→ SNS: 作者を新規作成し、詳細行が入れ替わり、著者クレジットが付く。path は動かない', async () => {
    const pub = await db.publisher.create({ data: { name: 'サークル' } });
    const id = await make('A', { platformId: buyId, path: 'contents/1' });
    await db.contentPurchase.create({ data: { contentId: id, publisherId: pub.id } });
    const res = await run(id, {
      to: 'social_media',
      platformId: snsId,
      author: { name: '新作者' }
    });
    expect(res).toEqual({ id, platformType: 'social_media' });
    expect(await db.contentPurchase.count({ where: { contentId: id } })).toBe(0);
    const sns = await db.contentSocialMedia.findUniqueOrThrow({ where: { contentId: id } });
    const creator = await db.creator.findUniqueOrThrow({ where: { id: sns.authorId } });
    expect(creator.name).toBe('新作者');
    expect(await db.contentCreatorAssignment.count({ where: { contentId: id } })).toBe(1);
    const c = await db.content.findUniqueOrThrow({ where: { id } });
    expect([c.platformId, c.path]).toEqual([snsId, 'contents/1']);
    expect(await db.publisher.count()).toBe(1);
  });

  it('SNS → 購入（作者を引き継ぎ）、SNS → 購入（サークル）', async () => {
    const author = await db.creator.create({ data: { name: '作者' } });
    const id = await make('A', { platformId: snsId });
    await db.contentSocialMedia.create({ data: { contentId: id, authorId: author.id } });
    await run(id, { to: 'purchase', owner: { author: { id: author.id } } });
    expect(await db.contentPurchase.findUniqueOrThrow({ where: { contentId: id } })).toMatchObject({
      authorId: author.id,
      publisherId: null
    });
    // 同じ作者のクレジットは 1 行のまま
    expect(await db.contentCreatorAssignment.count({ where: { contentId: id } })).toBe(1);
    // サブスクではなく購入 → 購入は同じ種類で 400
    await expectError(
      run(id, { to: 'purchase', owner: { author: { id: author.id } } }),
      400,
      '今と同じ種類です'
    );
  });

  it('SNS → 購入（サークル）へも付け替えられ、サイトは未設定にできる', async () => {
    const author = await db.creator.create({ data: { name: '作者' } });
    const id = await make('A', { platformId: snsId });
    await db.contentSocialMedia.create({ data: { contentId: id, authorId: author.id } });
    await run(id, { to: 'purchase', platformId: null, owner: { publisher: { name: '円' } } });
    const p = await db.contentPurchase.findUniqueOrThrow({ where: { contentId: id } });
    expect(p.authorId).toBeNull();
    expect(p.publisherId).not.toBeNull();
    expect((await db.content.findUniqueOrThrow({ where: { id } })).platformId).toBeNull();
    // 前の作者のクレジットは外さない
  });

  it('購入へ付け替えると価格記録の期限・プランが外れ、金額は残る。サブスクへは外さない', async () => {
    const author = await db.creator.create({ data: { name: '作者' } });
    const plan = await db.subscriptionPlan.create({
      data: { name: 'P', tier: 1, authorId: author.id }
    });
    const id = await make('A', { platformId: subId });
    await db.contentSubscription.create({
      data: { contentId: id, authorId: author.id, planId: plan.id }
    });
    await db.priceRecord.create({
      data: {
        contentId: id,
        priceType: 'paid',
        price: 500,
        expiresAt: new Date('2030-01-01'),
        subscriptionPlanId: plan.id
      }
    });
    await run(id, { to: 'purchase', owner: { author: { id: author.id } } });
    const rec = await db.priceRecord.findFirstOrThrow({ where: { contentId: id } });
    expect(rec.expiresAt).toBeNull();
    expect(rec.subscriptionPlanId).toBeNull();
    expect(Number(rec.price)).toBe(500);
    expect(await db.contentSubscription.count({ where: { contentId: id } })).toBe(0);
  });

  it('購入 → サブスク: 作者のプランを結べる。他人のプランは 400 で何も変わらない', async () => {
    const mine = await db.creator.create({ data: { name: '作者' } });
    const other = await db.creator.create({ data: { name: '他人' } });
    const myPlan = await db.subscriptionPlan.create({
      data: { name: 'P', tier: 1, authorId: mine.id }
    });
    const otherPlan = await db.subscriptionPlan.create({
      data: { name: 'Q', tier: 1, authorId: other.id }
    });
    const pub = await db.publisher.create({ data: { name: 'サークル' } });
    const id = await make('A', { platformId: buyId });
    await db.contentPurchase.create({ data: { contentId: id, publisherId: pub.id } });
    await db.priceRecord.create({ data: { contentId: id, priceType: 'paid', price: 1 } });

    await expectError(
      run(id, {
        to: 'subscription',
        platformId: subId,
        author: { id: mine.id },
        planId: otherPlan.id
      }),
      400,
      'プランは作者「作者」のものを選んでください'
    );
    await expectError(
      run(id, { to: 'subscription', platformId: subId, author: { id: mine.id }, planId: 9999 }),
      400,
      'プランが見つかりません'
    );
    expect(await db.contentPurchase.count({ where: { contentId: id } })).toBe(1);
    expect((await db.content.findUniqueOrThrow({ where: { id } })).platformId).toBe(buyId);

    await run(id, {
      to: 'subscription',
      platformId: subId,
      author: { id: mine.id },
      planId: myPlan.id
    });
    expect(
      (await db.contentSubscription.findUniqueOrThrow({ where: { contentId: id } })).planId
    ).toBe(myPlan.id);
  });

  it('作者が空なら 400（サークルからの付け替えで作者必須）', async () => {
    const pub = await db.publisher.create({ data: { name: 'サークル' } });
    const id = await make('A');
    await db.contentPurchase.create({ data: { contentId: id, publisherId: pub.id } });
    await expectError(
      run(id, { to: 'social_media', author: { id: null, name: '' } }),
      400,
      '作者を入れてください'
    );
    expect(await db.contentPurchase.count({ where: { contentId: id } })).toBe(1);
  });

  it('購入への持ち主が両方 / 無しなら 400 で詳細行は元のまま', async () => {
    const author = await db.creator.create({ data: { name: '作者' } });
    const id = await make('A');
    await db.contentSocialMedia.create({ data: { contentId: id, authorId: author.id } });
    await expect(run(id, { to: 'purchase', owner: {} })).rejects.toMatchObject({ status: 400 });
    expect(await db.contentSocialMedia.count({ where: { contentId: id } })).toBe(1);
  });

  it('サイトが種別違いなら 400、externalId / url は付け替えても残る', async () => {
    const author = await db.creator.create({ data: { name: '作者' } });
    const id = await make('A', { platformId: buyId, externalId: 'e1', url: 'https://x/e1' });
    await db.contentPurchase.create({ data: { contentId: id, authorId: author.id } });
    await expectError(
      run(id, { to: 'subscription', author: { id: author.id } }),
      400,
      'サイト「DLsite」はサブスクのサイトではありません。選び直してください'
    );
    await run(id, { to: 'subscription', platformId: subId, author: { id: author.id } });
    expect(await db.content.findUniqueOrThrow({ where: { id } })).toMatchObject({
      platformId: subId,
      externalId: 'e1',
      url: 'https://x/e1'
    });
  });

  it('移る先のサイトに同じ作品 ID があれば 409 で全部戻る', async () => {
    const author = await db.creator.create({ data: { name: '作者' } });
    await make('B', { platformId: subId, externalId: 'dup' });
    const id = await make('A', { platformId: buyId, externalId: 'dup' });
    await db.contentPurchase.create({ data: { contentId: id, authorId: author.id } });
    await expectError(
      run(id, { to: 'subscription', platformId: subId, author: { id: author.id } }),
      409,
      '同じプラットフォームに同じ作品IDの作品が既にあります'
    );
    expect(await db.contentPurchase.count({ where: { contentId: id } })).toBe(1);
    expect(await db.contentSubscription.count({ where: { contentId: id } })).toBe(0);
  });

  it('404 / バリアント 400 / ゴミ箱 409 / 処理中 409 / accessedAt は進めない', async () => {
    await expectError(run(99999, { to: 'purchase', owner: {} }), 404, '作品が見つかりません');
    const author = await db.creator.create({ data: { name: '作者' } });
    const main = await make('M');
    const variant = await make('V', { parentContentId: main });
    await expectError(
      run(variant, { to: 'social_media', author: { id: author.id } }),
      400,
      'バリアントの種類は本体に従います'
    );
    const trashed = await make('T', { deletedAt: new Date() });
    await expectError(
      run(trashed, { to: 'social_media', author: { id: author.id } }),
      409,
      'ゴミ箱にある作品は種類を変えられません'
    );
    const busy = await make('B');
    fs.mkdirSync(path.join(dataDir, '.staging', String(busy)), { recursive: true });
    fs.writeFileSync(path.join(dataDir, '.staging', String(busy), 'f.bin'), 'x');
    await expectError(
      run(busy, { to: 'social_media', author: { id: author.id } }),
      409,
      '作品がアップロード中です。完了するまで編集できません。'
    );
    const at = new Date('2020-01-01');
    const ok = await make('OK', { accessedAt: at });
    await run(ok, { to: 'social_media', author: { id: author.id } });
    expect((await db.content.findUniqueOrThrow({ where: { id: ok } })).accessedAt).toEqual(at);
  });
});
