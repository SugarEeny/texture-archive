// @vitest-environment node
import { describe, it, expect, beforeEach, afterAll, vi } from 'vitest';
import { createTestDb } from '../../test/createTestApp';
import type { PrismaClient } from '../prismaClient';
import { resolveSiteTerms } from './resolveSiteTerms';

// siteTermAlias / platform を deleteMany するため専用 numbered DB を使う（共有 test.db だと他テストと並列衝突する）
const db = createTestDb('test138.db');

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

const alias = (platformId: number, kind: string, sourceTerm: string, targetId: string) =>
  db.siteTermAlias.create({ data: { platformId, kind, sourceTerm, targetId } });

describe('resolveSiteTerms', () => {
  it('対応がある表記はマスタ id、無い表記は null を入力と同じ順・同じ長さで返す', async () => {
    await alias(platformA, 'workFormat', 'ボイス・ASMR', 'voice');
    await alias(platformA, 'workFormat', '漫画', 'manga');

    const res = await resolveSiteTerms(db, platformA, 'workFormat', [
      '漫画',
      '未知の表記',
      'ボイス・ASMR'
    ]);

    expect(res).toEqual(['manga', null, 'voice']);
  });

  it('同じ表記でも platformId が違えば引けない（鍵に platform を含める）', async () => {
    await alias(platformA, 'workFormat', '漫画', 'manga');

    expect(await resolveSiteTerms(db, platformB, 'workFormat', ['漫画'])).toEqual([null]);
    expect(await resolveSiteTerms(db, platformA, 'workFormat', ['漫画'])).toEqual(['manga']);
  });

  it('kind が違えば引けない（同じ platformId・同じ表記でも workFormat と ageRating は別行）', async () => {
    // 「全年齢」を workFormat の表記として登録しても、ageRating の解決には使われない
    await alias(platformA, 'workFormat', '全年齢', 'manga');

    expect(await resolveSiteTerms(db, platformA, 'ageRating', ['全年齢'])).toEqual([null]);
    expect(await resolveSiteTerms(db, platformA, 'workFormat', ['全年齢'])).toEqual(['manga']);
  });

  it('NFD 入力や前後の空白付きでも NFC 保存行に当たる（参照側でも normalizeSourceTerm を通す）', async () => {
    const nfc = 'ボイス・ASMR'.normalize('NFC');
    const nfd = nfc.normalize('NFD');
    expect(nfd).not.toBe(nfc);
    await alias(platformA, 'workFormat', nfc, 'voice');

    expect(await resolveSiteTerms(db, platformA, 'workFormat', [nfd, `  ${nfc}  `])).toEqual([
      'voice',
      'voice'
    ]);
  });

  it('大小非畳込みを DB 経由でも固定する', async () => {
    await alias(platformA, 'ageRating', 'ALL', 'all');

    expect(await resolveSiteTerms(db, platformA, 'ageRating', ['ALL', 'all'])).toEqual([
      'all',
      null
    ]);
  });

  it('重複した表記を渡しても各位置に同じ結果が入る', async () => {
    await alias(platformA, 'ageRating', '全年齢', 'all');

    expect(
      await resolveSiteTerms(db, platformA, 'ageRating', ['全年齢', '全年齢', 'x', '全年齢'])
    ).toEqual(['all', 'all', null, 'all']);
  });

  it('空配列は空配列で、クエリを撃たない', async () => {
    // DB は外部依存なのでスタブで「撃っていない」ことを見る
    const findMany = vi.fn();
    const stub = { siteTermAlias: { findMany } } as unknown as PrismaClient;

    expect(await resolveSiteTerms(stub, platformA, 'workFormat', [])).toEqual([]);
    expect(findMany).not.toHaveBeenCalled();
  });

  it('何件渡しても 1 クエリで引く', async () => {
    const findMany = vi.fn().mockResolvedValue([{ sourceTerm: '漫画', targetId: 'manga' }]);
    const stub = { siteTermAlias: { findMany } } as unknown as PrismaClient;

    expect(await resolveSiteTerms(stub, platformA, 'workFormat', ['漫画', '未知', '漫画'])).toEqual(
      ['manga', null, 'manga']
    );
    expect(findMany).toHaveBeenCalledTimes(1);
  });
});
