// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { collectedEnvelopeSchema } from '../../server/helpers/inbox/collectedSchema';
import {
  buildCollectedItems,
  type CollectedScenario,
  type SeedCollectedItem
} from './collectedEnvelopes';
import {
  NEW_NAMES,
  PLATFORM_TYPE,
  SEED_MASTER_NAMES,
  SEED_SNS,
  SEED_STORES,
  SEED_SUBSCRIPTIONS
} from './seedInboxNames';

const BASE = new Date('2026-11-04T03:00:00.000Z');
const items = buildCollectedItems(BASE);
const withScenario = (s: CollectedScenario): SeedCollectedItem[] =>
  items.filter((i) => i.scenarios.includes(s));

describe('buildCollectedItems', () => {
  it('20〜30 件ある', () => {
    expect(items.length).toBeGreaterThanOrEqual(20);
    expect(items.length).toBeLessThanOrEqual(30);
  });

  it('全ての封筒が採録のスキーマを通る', () => {
    for (const item of items) {
      const r = collectedEnvelopeSchema.safeParse(item.envelope);
      expect(r.success, JSON.stringify(r.error?.issues)).toBe(true);
    }
  });

  it('同じ基準日なら同じ結果、別の日なら日時が変わる', () => {
    expect(buildCollectedItems(new Date(BASE))).toEqual(items);
    expect(buildCollectedItems(new Date('2026-12-01T00:00:00.000Z'))).not.toEqual(items);
  });

  it('宣言した全ての状態が 1 件以上ある', () => {
    const all: CollectedScenario[] = [
      'new',
      'purchaseTimed',
      'purchaseDateOnly',
      'noPurchase',
      'broken',
      'updatedFirst',
      'updatedSecond',
      'keptOlderFirst',
      'keptOlderSecond',
      'keptBrokenFirst',
      'keptBrokenSecond',
      'attachCandidate',
      'article',
      'articleWork',
      'releasedAtTimed',
      'unregisteredSite',
      'subscriptionSitePurchase',
      'requiredFee'
    ];
    for (const s of all) expect(withScenario(s).length, s).toBeGreaterThan(0);
  });

  it('サブスク種別のサイトの購入付き採録は代表者があり、サークルが無い', () => {
    const list = withScenario('subscriptionSitePurchase');
    expect(list.length).toBeGreaterThan(0);
    for (const i of list) {
      expect(i.envelope.platformType).toBe('subscription');
      expect(i.envelope.purchase).toBeDefined();
      expect(i.envelope.payload.primaryCreator).toBeTruthy();
      expect(i.envelope.payload.publisher).toBeUndefined();
    }
  });

  it('壊れた採録は missing が非空、普通の採録は空', () => {
    for (const i of withScenario('broken')) expect(i.envelope.missing?.length).toBeGreaterThan(0);
    for (const i of withScenario('new')) expect(i.envelope.missing ?? []).toEqual([]);
  });

  it('購入の時刻付きと日付だけの両方がある', () => {
    for (const i of withScenario('purchaseTimed')) {
      expect(i.envelope.purchase?.purchasedAt).toMatch(/T\d{2}:\d{2}:\d{2}\+09:00$/);
    }
    for (const i of withScenario('purchaseDateOnly')) {
      expect(i.envelope.purchase?.purchasedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
    for (const i of withScenario('noPurchase')) expect(i.envelope.purchase).toBeUndefined();
  });

  it('時刻付きの世に出た日時は releasedAt を持つ', () => {
    for (const i of withScenario('releasedAtTimed')) {
      expect(i.envelope.payload.releasedAt).toMatch(/\+09:00$/);
    }
  });

  it('記事本文あり・ファイル無しの記事の作品・束を後で足す記事がある', () => {
    for (const i of withScenario('article')) expect(i.envelope.payload.articleBody).toBeTruthy();
    expect(withScenario('articleWork').every((i) => !i.filesLater)).toBe(true);
    expect(items.some((i) => i.filesLater === 'images')).toBe(true);
    expect(
      items.every((i) => i.envelope.files === undefined && i.envelope.thumbnail === undefined)
    ).toBe(true);
  });

  it('全ての封筒に platformType が付き、seed のプラットフォームの種別と一致する', () => {
    for (const i of items) {
      expect(i.envelope.platformType, i.key).toBe(PLATFORM_TYPE[i.envelope.platform]);
    }
    for (const n of SEED_STORES) expect(PLATFORM_TYPE[n]).toBe('purchase');
    for (const n of SEED_SUBSCRIPTIONS) expect(PLATFORM_TYPE[n]).toBe('subscription');
    for (const n of SEED_SNS) expect(PLATFORM_TYPE[n]).toBe('social_media');
  });

  it('未登録のサイトは購入・サブスク・SNS の 3 種類の申告を含む', () => {
    const types = withScenario('unregisteredSite').map((i) => i.envelope.platformType);
    expect(new Set(types)).toEqual(new Set(['purchase', 'subscription', 'social_media']));
  });

  it('SNS の採録が登録済みと未登録の両方にある', () => {
    const sns = items.filter((i) => i.envelope.platformType === 'social_media');
    const names = new Set(sns.map((i) => i.envelope.platform));
    expect(SEED_SNS.some((n) => names.has(n))).toBe(true);
    expect([...names].some((n) => !(SEED_SNS as readonly string[]).includes(n))).toBe(true);
  });

  it('未登録のサイト名が Platform の既知の名前と重ならない', () => {
    const known = new Set<string>([...SEED_STORES, ...SEED_SUBSCRIPTIONS, ...SEED_SNS]);
    const unknown = withScenario('unregisteredSite').map((i) => i.envelope.platform);
    expect(unknown.length).toBeGreaterThan(0);
    for (const p of unknown) expect(known.has(p)).toBe(false);
  });

  it('updated / kept の組: 2 回目は同じ鍵で後ろに並び、期待結果が決まっている', () => {
    const pair = (first: CollectedScenario, second: CollectedScenario) => {
      const a = withScenario(first)[0];
      const b = withScenario(second)[0];
      expect(b.key).toBe(a.key);
      expect(items.indexOf(b)).toBeGreaterThan(items.indexOf(a));
      return { a, b };
    };
    const upd = pair('updatedFirst', 'updatedSecond');
    expect(upd.b.expectOutcome).toBe('updated');
    expect(upd.b.envelope.collectedAt > upd.a.envelope.collectedAt).toBe(true);
    expect(upd.b.envelope.missing ?? []).toEqual([]);

    const older = pair('keptOlderFirst', 'keptOlderSecond');
    expect(older.b.expectOutcome).toBe('kept');
    expect(older.b.envelope.collectedAt < older.a.envelope.collectedAt).toBe(true);

    const broken = pair('keptBrokenFirst', 'keptBrokenSecond');
    expect(broken.b.expectOutcome).toBe('kept');
    expect(broken.b.envelope.collectedAt > broken.a.envelope.collectedAt).toBe(true);
    expect(broken.a.envelope.missing ?? []).toEqual([]);
    expect(broken.b.envelope.missing?.length).toBeGreaterThan(0);
  });

  it('(platform, externalId) の重複は上記の組だけ', () => {
    const counts = new Map<string, number>();
    for (const i of items) counts.set(i.key, (counts.get(i.key) ?? 0) + 1);
    const dup = [...counts].filter(([, n]) => n > 1).map(([k]) => k);
    expect(dup.length).toBe(3);
    for (const k of dup) expect(counts.get(k)).toBe(2);
  });

  it('attach 候補が 2 件以上ある', () => {
    expect(withScenario('attachCandidate').length).toBeGreaterThanOrEqual(2);
  });

  it('作者・タグ・シリーズ・パブリッシャーに seed にある名前と無い名前が混ざる', () => {
    const used = (pick: (p: SeedCollectedItem['envelope']['payload']) => (string | undefined)[]) =>
      new Set(items.flatMap((i) => pick(i.envelope.payload)).filter((x): x is string => !!x));
    const creators = used((p) => (p.creators ?? []).map((c) => c.name));
    const tags = used((p) => p.tagNames ?? []);
    const series = used((p) => [p.seriesName]);
    const publishers = used((p) => [p.publisher]);
    const both = (set: Set<string>, seed: readonly string[], fresh: readonly string[]) => {
      expect(seed.some((n) => set.has(n))).toBe(true);
      expect(fresh.some((n) => set.has(n))).toBe(true);
    };
    both(creators, SEED_MASTER_NAMES.creators, NEW_NAMES.creators);
    both(tags, SEED_MASTER_NAMES.tags, NEW_NAMES.tags);
    both(series, SEED_MASTER_NAMES.series, NEW_NAMES.series);
    both(publishers, SEED_MASTER_NAMES.publishers, NEW_NAMES.publishers);
  });

  it('作品形式の表記がばらける', () => {
    const formats = new Set(items.map((i) => i.envelope.payload.workFormat).filter(Boolean));
    for (const f of ['漫画', 'CG・イラスト', 'ボイス・ASMR', '動画', '小説', 'ゲーム']) {
      expect(formats.has(f), f).toBe(true);
    }
  });
});

describe('名前表と seed.ts の一致', () => {
  const seedSource = readFileSync(join(__dirname, '../seed.ts'), 'utf8');

  it('プラットフォーム名と seed にあるはずの名前が seed.ts に書かれている', () => {
    const must = [
      ...SEED_STORES,
      ...SEED_SUBSCRIPTIONS,
      ...SEED_MASTER_NAMES.creators,
      ...SEED_MASTER_NAMES.publishers,
      ...SEED_MASTER_NAMES.series
    ];
    for (const name of must) expect(seedSource.includes(`'${name}'`), name).toBe(true);
    for (const tag of SEED_MASTER_NAMES.tags) {
      expect(seedSource.includes(`title: '${tag}'`), tag).toBe(true);
    }
  });

  it('「seed に無い」名前は seed.ts に出てこない', () => {
    const fresh = [
      ...NEW_NAMES.creators,
      ...NEW_NAMES.publishers,
      ...NEW_NAMES.series,
      ...NEW_NAMES.tags
    ];
    for (const name of fresh) expect(seedSource.includes(`'${name}'`), name).toBe(false);
  });
});
