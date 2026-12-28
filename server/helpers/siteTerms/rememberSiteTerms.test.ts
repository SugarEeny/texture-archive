// @vitest-environment node
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { createTestDb } from '../../test/createTestApp';
import { HttpError } from '../HttpError';
import { rememberSiteTerms } from './rememberSiteTerms';
import type { SiteTermAliasItem } from './rememberSiteTerms';

// siteTermAlias / platform を deleteMany するため専用 numbered DB を使う（共有 test.db だと他テストと並列衝突する）
const db = createTestDb('test139.db');

let platformA = 0;
let platformB = 0;

beforeEach(async () => {
  await db.siteTermAlias.deleteMany();
  await db.platform.deleteMany();
  const [a, b] = await Promise.all([
    db.platform.create({ data: { name: '用語テストA' } }),
    db.platform.create({ data: { name: '用語テストB' } })
  ]);
  platformA = a.id;
  platformB = b.id;
  // db push 直後の DB はマスタが空なので、FK が要る contentType / maturityRating は upsert で用意する
  await Promise.all([
    db.contentType.upsert({
      where: { id: 'voice' },
      update: {},
      create: { id: 'voice', name: '音声作品' }
    }),
    db.contentType.upsert({
      where: { id: 'manga' },
      update: {},
      create: { id: 'manga', name: '漫画' }
    }),
    db.maturityRating.upsert({
      where: { id: 'all' },
      update: {},
      create: { id: 'all', name: '全年齢' }
    }),
    db.maturityRating.upsert({
      where: { id: 'r18' },
      update: {},
      create: { id: 'r18', name: 'R18' }
    })
  ]);
});
afterAll(async () => {
  await db.$disconnect();
});

const rows = () =>
  db.siteTermAlias.findMany({
    orderBy: { id: 'asc' },
    select: { platformId: true, kind: true, sourceTerm: true, targetId: true }
  });

const expectRejected = async (items: SiteTermAliasItem[]): Promise<HttpError> => {
  try {
    await rememberSiteTerms(db, items);
  } catch (e) {
    return e as HttpError;
  }
  throw new Error('拒否されなかった');
};

describe('rememberSiteTerms', () => {
  it('新規は created で行が増え、結果は items と同じ順で返る', async () => {
    const res = await rememberSiteTerms(db, [
      { platformId: platformA, kind: 'workFormat', sourceTerm: '漫画', targetId: 'manga' },
      { platformId: platformA, kind: 'ageRating', sourceTerm: '全年齢', targetId: 'all' }
    ]);

    expect(res).toEqual([
      {
        platformId: platformA,
        kind: 'workFormat',
        sourceTerm: '漫画',
        targetId: 'manga',
        outcome: 'created'
      },
      {
        platformId: platformA,
        kind: 'ageRating',
        sourceTerm: '全年齢',
        targetId: 'all',
        outcome: 'created'
      }
    ]);
    expect(await rows()).toEqual([
      { platformId: platformA, kind: 'workFormat', sourceTerm: '漫画', targetId: 'manga' },
      { platformId: platformA, kind: 'ageRating', sourceTerm: '全年齢', targetId: 'all' }
    ]);
  });

  it('同鍵で別 targetId は updated（行は増えない）', async () => {
    await rememberSiteTerms(db, [
      { platformId: platformA, kind: 'workFormat', sourceTerm: '漫画', targetId: 'manga' }
    ]);

    const res = await rememberSiteTerms(db, [
      { platformId: platformA, kind: 'workFormat', sourceTerm: '漫画', targetId: 'voice' }
    ]);

    expect(res.map((r) => r.outcome)).toEqual(['updated']);
    expect(await rows()).toEqual([
      { platformId: platformA, kind: 'workFormat', sourceTerm: '漫画', targetId: 'voice' }
    ]);
  });

  it('同鍵で同 targetId は unchanged（行数も値も変わらない）', async () => {
    const item: SiteTermAliasItem = {
      platformId: platformA,
      kind: 'workFormat',
      sourceTerm: '漫画',
      targetId: 'manga'
    };
    await rememberSiteTerms(db, [item]);

    const res = await rememberSiteTerms(db, [item]);

    expect(res.map((r) => r.outcome)).toEqual(['unchanged']);
    expect(await rows()).toEqual([item]);
  });

  it('同一リクエスト内の同鍵重複は後勝ちで 1 行（結果も 1 件）', async () => {
    const res = await rememberSiteTerms(db, [
      { platformId: platformA, kind: 'workFormat', sourceTerm: '漫画', targetId: 'manga' },
      { platformId: platformA, kind: 'ageRating', sourceTerm: '全年齢', targetId: 'all' },
      { platformId: platformA, kind: 'workFormat', sourceTerm: '漫画', targetId: 'voice' }
    ]);

    expect(res).toEqual([
      {
        platformId: platformA,
        kind: 'workFormat',
        sourceTerm: '漫画',
        targetId: 'voice',
        outcome: 'created'
      },
      {
        platformId: platformA,
        kind: 'ageRating',
        sourceTerm: '全年齢',
        targetId: 'all',
        outcome: 'created'
      }
    ]);
    expect(await rows()).toEqual([
      { platformId: platformA, kind: 'workFormat', sourceTerm: '漫画', targetId: 'voice' },
      { platformId: platformA, kind: 'ageRating', sourceTerm: '全年齢', targetId: 'all' }
    ]);
  });

  it('kind が違えば同じ platformId・同じ表記でも別行として扱う（畳まれない）', async () => {
    const res = await rememberSiteTerms(db, [
      { platformId: platformA, kind: 'workFormat', sourceTerm: '全年齢', targetId: 'manga' },
      { platformId: platformA, kind: 'ageRating', sourceTerm: '全年齢', targetId: 'all' }
    ]);

    expect(res.map((r) => r.outcome)).toEqual(['created', 'created']);
    expect(await rows()).toHaveLength(2);
  });

  it('NFD と NFC の同じ表記は正規化後に同鍵として畳む', async () => {
    const nfc = 'ボイス・ASMR'.normalize('NFC');
    const nfd = nfc.normalize('NFD');
    expect(nfd).not.toBe(nfc);

    const res = await rememberSiteTerms(db, [
      { platformId: platformA, kind: 'workFormat', sourceTerm: nfd, targetId: 'voice' },
      { platformId: platformA, kind: 'workFormat', sourceTerm: nfc, targetId: 'manga' }
    ]);

    expect(res).toEqual([
      {
        platformId: platformA,
        kind: 'workFormat',
        sourceTerm: nfc,
        targetId: 'manga',
        outcome: 'created'
      }
    ]);
    expect(await rows()).toEqual([
      { platformId: platformA, kind: 'workFormat', sourceTerm: nfc, targetId: 'manga' }
    ]);
  });

  it('別プラットフォームの同じ表記は別行（鍵に platform を含める）', async () => {
    const res = await rememberSiteTerms(db, [
      { platformId: platformA, kind: 'workFormat', sourceTerm: '漫画', targetId: 'manga' },
      { platformId: platformB, kind: 'workFormat', sourceTerm: '漫画', targetId: 'voice' }
    ]);

    expect(res.map((r) => r.outcome)).toEqual(['created', 'created']);
    expect(await rows()).toHaveLength(2);
  });

  it('sourceTerm は正規化してから書く（NFD・前後空白 → NFC・trim 済みで保存）', async () => {
    const nfc = 'ボイス・ASMR'.normalize('NFC');
    const nfd = nfc.normalize('NFD');
    expect(nfd).not.toBe(nfc);

    const res = await rememberSiteTerms(db, [
      { platformId: platformA, kind: 'workFormat', sourceTerm: `  ${nfd}  `, targetId: 'voice' }
    ]);

    expect(res[0].sourceTerm).toBe(nfc);
    expect(await rows()).toEqual([
      { platformId: platformA, kind: 'workFormat', sourceTerm: nfc, targetId: 'voice' }
    ]);
  });

  it('未登録の platformId は 400 で、どの item かが extra に載り、1 行も書かれない', async () => {
    const err = await expectRejected([
      { platformId: platformA, kind: 'workFormat', sourceTerm: '漫画', targetId: 'manga' },
      { platformId: 999999, kind: 'workFormat', sourceTerm: 'ボイス', targetId: 'voice' }
    ]);

    expect(err).toBeInstanceOf(HttpError);
    expect(err.status).toBe(400);
    expect(err.extra).toEqual({
      field: 'platformId',
      index: 1,
      item: { platformId: 999999, kind: 'workFormat', sourceTerm: 'ボイス', targetId: 'voice' }
    });
    // 先頭の正しい item も書かれていない（事前検証で全件止める）
    expect(await rows()).toEqual([]);
  });

  it('未登録の targetId は 400 で、どの item かが extra に載り、1 行も書かれない', async () => {
    const err = await expectRejected([
      { platformId: platformA, kind: 'workFormat', sourceTerm: '漫画', targetId: 'manga' },
      { platformId: platformA, kind: 'workFormat', sourceTerm: 'ゲーム', targetId: 'game-unknown' }
    ]);

    expect(err).toBeInstanceOf(HttpError);
    expect(err.status).toBe(400);
    expect(err.extra).toEqual({
      field: 'targetId',
      index: 1,
      item: {
        platformId: platformA,
        kind: 'workFormat',
        sourceTerm: 'ゲーム',
        targetId: 'game-unknown'
      }
    });
    expect(await rows()).toEqual([]);
  });

  it('kind ごとに targetId の検証先マスタが違う（workFormat に MaturityRating の id を渡すと 400、その逆も）', async () => {
    // 'all' は MaturityRating の id なので、workFormat（ContentType が寄せ先）には無い
    const errWorkFormat = await expectRejected([
      { platformId: platformA, kind: 'workFormat', sourceTerm: '全年齢', targetId: 'all' }
    ]);
    expect(errWorkFormat.status).toBe(400);
    expect(errWorkFormat.extra).toMatchObject({ field: 'targetId' });

    // 'manga' は ContentType の id なので、ageRating（MaturityRating が寄せ先）には無い
    const errAgeRating = await expectRejected([
      { platformId: platformA, kind: 'ageRating', sourceTerm: '漫画向け', targetId: 'manga' }
    ]);
    expect(errAgeRating.status).toBe(400);
    expect(errAgeRating.extra).toMatchObject({ field: 'targetId' });

    expect(await rows()).toEqual([]);
  });

  it('空の items は何もせず空配列を返す', async () => {
    expect(await rememberSiteTerms(db, [])).toEqual([]);
    expect(await rows()).toEqual([]);
  });
});
