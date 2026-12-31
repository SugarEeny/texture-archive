// @vitest-environment node
/**
 * 一括反映の「計画」。**何も書かない**ことと、既定モードの結果が
 * 取り込みダイアログの既定チェック（＝1件ずつ確定した場合）と一致することを固定する。
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import path from 'path';
import { createDb } from '../prismaClient';
import { ALL_FIELDS, type ApplyOptions } from './applyPlanTypes';
import { buildApplyPlan, loadApplyTargetIds } from './applyPlan';

// platform / content を deleteMany するため専用 numbered DB を使う
const testDbPath = path.resolve(__dirname, '../../../prisma/test141.db');
const db = createDb(`file:${testDbPath}`);

const DEFAULT_OPTIONS: ApplyOptions = { fields: ALL_FIELDS, overwrite: false };

let platformId: number;

async function seedCollected(
  externalId: string,
  payload: Record<string, unknown>,
  purchase?: { price: number; purchasedAt: string }
) {
  return db.collectedMetadata.create({
    data: {
      platformId,
      externalId,
      url: `https://example.test/${externalId}`,
      payload: JSON.stringify({ creators: [], tagNames: [], ...payload }),
      missing: '[]',
      moduleVersion: 1,
      collectedAt: new Date('2026-09-01T00:00:00.000Z'),
      ...(purchase
        ? { price: purchase.price, currency: 'JPY', purchasedAt: new Date(purchase.purchasedAt) }
        : {})
    }
  });
}

async function seedContent(externalId: string, data: Record<string, unknown> = {}) {
  return db.content.create({
    data: { title: '既存の作品', contentTypeId: 'manga', platformId, externalId, ...data }
  });
}

beforeEach(async () => {
  await db.priceRecord.deleteMany();
  await db.contentTagAssignment.deleteMany();
  await db.collectedMetadata.deleteMany();
  await db.content.deleteMany();
  await db.tag.deleteMany();
  await db.platform.deleteMany();
  await db.contentType.upsert({
    where: { id: 'manga' },
    create: { id: 'manga', name: '漫画' },
    update: {}
  });
  const platform = await db.platform.create({ data: { name: 'サイトA', type: 'purchase' } });
  platformId = platform.id;
});

afterAll(async () => {
  await db.$disconnect();
});

describe('loadApplyTargetIds', () => {
  it('鍵が一致する作品がある採録だけを返す', async () => {
    const withContent = await seedCollected('RJ01', { title: '採録A' });
    await seedCollected('RJ02', { title: '採録B' }); // 作品が無い
    await seedContent('RJ01');

    expect(await loadApplyTargetIds(db, {})).toEqual([withContent.id]);
  });

  // 消した作品に値を入れても画面に出ない。対象から外す
  it('ゴミ箱の作品は対象外', async () => {
    await seedCollected('RJ01', { title: '採録A' });
    await seedContent('RJ01', { deletedAt: new Date() });

    expect(await loadApplyTargetIds(db, {})).toEqual([]);
  });

  it('未取り込みの購入だけに絞れる', async () => {
    const bought = await seedCollected(
      'RJ01',
      { title: '採録A' },
      {
        price: 1188,
        purchasedAt: '2026-01-25T06:06:00.000Z'
      }
    );
    await seedCollected('RJ02', { title: '採録B' });
    await seedContent('RJ01');
    await seedContent('RJ02');

    expect(await loadApplyTargetIds(db, { unimportedPurchaseOnly: true })).toEqual([bought.id]);
  });
});

describe('buildApplyPlan - 既定モード（空欄を埋める / 追加する）', () => {
  it('空いている欄と買った事実が計画に載る', async () => {
    const collected = await seedCollected(
      'RJ01',
      { title: '採録の題名', seriesName: 'シリーズ', releaseDate: '2026-01-18' },
      { price: 1188, purchasedAt: '2026-01-25T06:06:00.000Z' }
    );
    const content = await seedContent('RJ01', { title: '' });

    const [row] = await buildApplyPlan(db, { ids: [collected.id], options: DEFAULT_OPTIONS });

    expect(row?.plan.contentId).toBe(content.id);
    expect(row?.plan.skipped).toBeNull();
    const keys = row?.plan.changes.map((c) => c.key);
    expect(keys).toContain('title');
    expect(keys).toContain('series');
    expect(keys).toContain('paid');
    expect(row?.write.paid).toMatchObject({ price: 1188, currency: 'JPY', recordId: null });
    expect(row?.write.linkPurchase).toBe(true);
  });

  // 既定モードは常に空欄補完（buildInitialSelection が現在値のある欄を選ばせない）なので、
  // 計画に載る変更点は replaces:false で固定できる（PlanPreview は before の有無で枠を変える）
  it('既定モードでは replaces が false で before は付かない', async () => {
    const collected = await seedCollected('RJ01', { title: '採録の題名' });
    await seedContent('RJ01', { title: '' });

    const [row] = await buildApplyPlan(db, { ids: [collected.id], options: DEFAULT_OPTIONS });

    const title = row?.plan.changes.find((c) => c.key === 'title');
    expect(title?.replaces).toBe(false);
    expect(title?.before).toBeUndefined();
  });

  // 既定モードの肝。人が入れた値を一括で潰さない
  it('既に値がある欄は計画に載らない', async () => {
    const collected = await seedCollected('RJ01', { title: '採録の題名' });
    await seedContent('RJ01', { title: '人が付けた題名', url: 'https://example.test/existing' });

    const [row] = await buildApplyPlan(db, { ids: [collected.id], options: DEFAULT_OPTIONS });

    expect(row?.plan.changes.map((c) => c.key)).not.toContain('title');
    expect(row?.plan.skipped).toBe('入れるものがありません');
  });

  // 一括反映は取り込み済みの作品が対象。記事本文は buildCollectedMetadata が載せないので、
  // 採録に articleBody があっても計画に記事は出ない
  it('採録に記事本文があっても一括反映では記事を書かない', async () => {
    const collected = await seedCollected('RJ01', {
      title: '採録の題名',
      articleBody: '本文 ![a](ta:images/1)'
    });
    await seedContent('RJ01', { title: '' });

    const [row] = await buildApplyPlan(db, { ids: [collected.id], options: DEFAULT_OPTIONS });

    expect(row?.plan.changes.map((c) => c.key)).toContain('title');
    expect(row?.plan.changes.map((c) => c.key)).not.toContain('articleBody');
    expect(JSON.stringify(row?.write)).not.toContain('本文');
  });

  it('項目を外すとその項目は載らない', async () => {
    const collected = await seedCollected('RJ01', { title: '採録の題名' });
    await seedContent('RJ01', { title: '', url: 'https://example.test/existing' });

    const [row] = await buildApplyPlan(db, {
      ids: [collected.id],
      options: { fields: { ...ALL_FIELDS, title: false }, overwrite: false }
    });

    expect(row?.plan.changes).toEqual([]);
  });

  // 一括で怖いのは「別の作品に入ること」。計画は必ず鍵一致の作品を指す
  it('計画は何も書かない', async () => {
    const collected = await seedCollected('RJ01', { title: '採録の題名' });
    const content = await seedContent('RJ01', { title: '' });

    await buildApplyPlan(db, { ids: [collected.id], options: DEFAULT_OPTIONS });

    const after = await db.content.findUnique({ where: { id: content.id } });
    expect(after?.title).toBe('');
    expect(await db.priceRecord.count()).toBe(0);
  });
});

describe('buildApplyPlan - 購入の持ち主（サークル / 作者）', () => {
  // 買い切りの作品は持ち主がサークルか作者のどちらか。代表者（primaryCreator）は
  // 「作った人」であって「買った相手」とは限らないので、サークル欄へ畳んで持ち主を書き換えない。
  async function seedOwned(kind: 'publisher' | 'author') {
    const owner = await db.creator.create({ data: { name: `作者-${Math.random()}` } });
    const publisher = await db.publisher.create({ data: { name: `サークル-${Math.random()}` } });
    const content = await seedContent('RJ01');
    await db.contentPurchase.create({
      data: {
        contentId: content.id,
        ...(kind === 'publisher' ? { publisherId: publisher.id } : { authorId: owner.id })
      }
    });
    const cleanup = async () => {
      await db.content.delete({ where: { id: content.id } });
      await db.publisher.delete({ where: { id: publisher.id } });
      await db.creator.delete({ where: { id: owner.id } });
    };
    return { owner, publisher, content, cleanup };
  }

  it('サークル側の作品は代表者だけの採録で持ち主を書かない（上書きモードでも）', async () => {
    const { cleanup } = await seedOwned('publisher');
    const collected = await seedCollected('RJ01', { primaryCreator: '代表者さん' });
    try {
      const [row] = await buildApplyPlan(db, {
        ids: [collected.id],
        options: { fields: ALL_FIELDS, overwrite: true }
      });

      expect(row?.plan.changes.map((c) => c.key)).not.toContain('publisher');
      expect(row?.write.update?.purchase).toBeUndefined();
    } finally {
      await cleanup();
    }
  });

  it('サークル側の作品は採録に publisher があるときだけサークルを書く', async () => {
    const { cleanup } = await seedOwned('publisher');
    const collected = await seedCollected('RJ01', {
      primaryCreator: '代表者さん',
      publisher: '採録のサークル'
    });
    try {
      const [row] = await buildApplyPlan(db, {
        ids: [collected.id],
        options: { fields: ALL_FIELDS, overwrite: true }
      });

      expect(row?.write.update?.purchase).toEqual({
        publisher: { id: null, name: '採録のサークル' }
      });
    } finally {
      await cleanup();
    }
  });

  // 「空欄の補完のみ」の画面の説明は「既にある値は触らない」
  it('既定モードでは、入っているサークルを置き換えない', async () => {
    const { cleanup } = await seedOwned('publisher');
    const collected = await seedCollected('RJ01', { publisher: '採録のサークル' });
    try {
      const [row] = await buildApplyPlan(db, { ids: [collected.id], options: DEFAULT_OPTIONS });
      expect(row?.plan.changes.map((c) => c.key)).not.toContain('publisher');
      expect(row?.write.update?.purchase).toBeUndefined();
    } finally {
      await cleanup();
    }
  });

  it('作者側の作品は publisher があってもサークル側へ切り替えない', async () => {
    const { cleanup } = await seedOwned('author');
    const collected = await seedCollected('RJ01', {
      primaryCreator: '代表者さん',
      publisher: '採録のサークル'
    });
    try {
      for (const overwrite of [false, true]) {
        const [row] = await buildApplyPlan(db, {
          ids: [collected.id],
          options: { fields: ALL_FIELDS, overwrite }
        });

        expect(row?.plan.changes.map((c) => c.key)).not.toContain('publisher');
        expect(row?.write.update?.purchase).toBeUndefined();
      }
    } finally {
      await cleanup();
    }
  });

  it('作者側の作品は代表者だけの採録でも作者を書かない（purchaseAuthor を計画が読まない）', async () => {
    const { cleanup } = await seedOwned('author');
    const collected = await seedCollected('RJ01', { primaryCreator: '代表者さん' });
    try {
      const [row] = await buildApplyPlan(db, {
        ids: [collected.id],
        options: { fields: ALL_FIELDS, overwrite: true }
      });

      expect(JSON.stringify(row?.write.update ?? {})).not.toContain('代表者さん');
    } finally {
      await cleanup();
    }
  });
});

describe('buildApplyPlan - 日付と日時', () => {
  it('採録の日時を UTC にして、日付と一緒に update へ載せる（既定モード・日付が空の作品）', async () => {
    const collected = await seedCollected('RJ01', {
      releaseDate: '2026-02-01',
      releasedAt: '2026-02-01T23:52:00+09:00'
    });
    await seedContent('RJ01');

    const [row] = await buildApplyPlan(db, { ids: [collected.id], options: DEFAULT_OPTIONS });

    expect(row?.write.update).toMatchObject({
      releaseDate: '2026-02-01',
      releasedAt: '2026-02-01T14:52:00.000Z'
    });
  });

  it('日付が入っていて時刻が無い作品へ、同じ日の時刻が届いたら既定モードでも入る', async () => {
    const collected = await seedCollected('RJ01', {
      releaseDate: '2026-02-01',
      releasedAt: '2026-02-01T23:52:00+09:00'
    });
    await seedContent('RJ01', { releaseDate: new Date('2026-02-01T00:00:00.000Z') });

    const [row] = await buildApplyPlan(db, { ids: [collected.id], options: DEFAULT_OPTIONS });

    expect(row?.write.update?.releasedAt).toBe('2026-02-01T14:52:00.000Z');
  });

  it('日付が入っていて既に時刻もある作品には、既定モードでは触れない', async () => {
    const collected = await seedCollected('RJ01', {
      releaseDate: '2026-02-01',
      releasedAt: '2026-02-01T23:52:00+09:00'
    });
    await seedContent('RJ01', {
      releaseDate: new Date('2026-02-01T00:00:00.000Z'),
      releasedAt: new Date('2026-02-01T14:52:00.000Z')
    });

    const [row] = await buildApplyPlan(db, { ids: [collected.id], options: DEFAULT_OPTIONS });

    expect(row?.write.update?.releaseDate).toBeUndefined();
  });

  it('上書きモードの日付だけの採録は releasedAt を送らない（時刻の扱いは保存側が決める）', async () => {
    const collected = await seedCollected('RJ01', { releaseDate: '2026-02-01' });
    await seedContent('RJ01', {
      releaseDate: new Date('2026-02-01T00:00:00.000Z'),
      releasedAt: new Date('2026-02-01T14:52:00.000Z')
    });

    const [row] = await buildApplyPlan(db, {
      ids: [collected.id],
      options: { fields: ALL_FIELDS, overwrite: true }
    });

    expect(row?.write.update?.releaseDate).toBe('2026-02-01');
    expect(row?.write.update).not.toHaveProperty('releasedAt');
  });
});

describe('buildApplyPlan - 上書きモード', () => {
  it('既に値がある欄も置き換える', async () => {
    const collected = await seedCollected('RJ01', { title: '採録の題名' });
    await seedContent('RJ01', { title: '人が付けた題名' });

    const [row] = await buildApplyPlan(db, {
      ids: [collected.id],
      options: { fields: ALL_FIELDS, overwrite: true }
    });

    expect(row?.plan.changes.find((c) => c.key === 'title')?.value).toBe('採録の題名');
    expect(row?.write.update?.title).toBe('採録の題名');
  });

  it('置き換える基本情報は before に現在値の表示文字列が入る（題名・リリース日）', async () => {
    const collected = await seedCollected('RJ01', {
      title: '採録の題名',
      releaseDate: '2026-02-01'
    });
    await seedContent('RJ01', {
      title: '人が付けた題名',
      releaseDate: new Date('2025-01-01T00:00:00.000Z')
    });

    const [row] = await buildApplyPlan(db, {
      ids: [collected.id],
      options: { fields: ALL_FIELDS, overwrite: true }
    });

    expect(row?.plan.changes.find((c) => c.key === 'title')).toMatchObject({
      replaces: true,
      before: '人が付けた題名'
    });
    expect(row?.plan.changes.find((c) => c.key === 'releaseDate')).toMatchObject({
      replaces: true,
      before: '2025-01-01'
    });
  });

  it('既存の購入価格は「書き換え先」として計画に載る', async () => {
    const collected = await seedCollected(
      'RJ01',
      { title: 'A' },
      {
        price: 1188,
        purchasedAt: '2026-01-25T06:06:00.000Z'
      }
    );
    const content = await seedContent('RJ01');
    const record = await db.priceRecord.create({
      data: { contentId: content.id, priceType: 'paid', price: 1320, currency: 'JPY' }
    });

    const [row] = await buildApplyPlan(db, {
      ids: [collected.id],
      options: { fields: ALL_FIELDS, overwrite: true }
    });

    expect(row?.write.paid).toMatchObject({ price: 1188, recordId: record.id });
    // 置き換え前の金額（1,320 JPY の形。実際の反映値は 1188 のまま変わらない）
    expect(row?.plan.changes.find((c) => c.key === 'paid')).toMatchObject({
      replaces: true,
      before: '1,320 JPY'
    });
  });

  // 2件あると「どれがこの購入か」を決められない。推測で選ぶと後から辿れなくなる
  it('購入価格が2件あるとスキップし、理由を返す', async () => {
    const collected = await seedCollected(
      'RJ01',
      { title: 'A' },
      {
        price: 1188,
        purchasedAt: '2026-01-25T06:06:00.000Z'
      }
    );
    const content = await seedContent('RJ01');
    for (const price of [1320, 1188]) {
      await db.priceRecord.create({
        data: { contentId: content.id, priceType: 'paid', price, currency: 'JPY' }
      });
    }

    const [row] = await buildApplyPlan(db, {
      ids: [collected.id],
      options: { fields: ALL_FIELDS, overwrite: true }
    });

    expect(row?.write.paid).toBeNull();
    // 他の項目が入る行でも「触らなかった」ことは出す（skipped は行ごと空のときだけ立つ）
    expect(row?.plan.notes).toContain('購入価格が2件以上あるため触りません');
  });

  it('既定モードで購入価格が既にある行は、その理由を出す', async () => {
    const collected = await seedCollected(
      'RJ01',
      { title: 'A' },
      {
        price: 1188,
        purchasedAt: '2026-01-25T06:06:00.000Z'
      }
    );
    const content = await seedContent('RJ01', {
      title: '人が付けた題名',
      url: 'https://example.test/existing'
    });
    for (const price of [1320, 1188]) {
      await db.priceRecord.create({
        data: { contentId: content.id, priceType: 'paid', price, currency: 'JPY' }
      });
    }

    const [row] = await buildApplyPlan(db, { ids: [collected.id], options: DEFAULT_OPTIONS });

    expect(row?.plan.changes).toEqual([]);
    // 既定モードでは「既にあるから入れない」。理由を言わないと、買った事実があるのに
    // 支出が付かないことが画面のどこにも出ない
    expect(row?.plan.skipped).toBe(
      '購入価格が既にあるため触りません（上書きモードで置き換えられます）'
    );
  });
});

// 鍵の組を OR で並べると行の数だけ条件の式が深くなり、SQLite の式の深さの上限に当たって
// 実行時に落ちる。ページの上限（500 件）で実際に通ることを実 DB で固定する
describe('buildApplyPlan - 上書きモードの作品形式の互換性', () => {
  async function planWithFormat(target: string, contentData: Record<string, unknown>) {
    for (const [id, name] of [
      ['image', '画像'],
      ['article', '記事'],
      ['cg', 'CG']
    ] as const) {
      await db.contentType.upsert({ where: { id }, create: { id, name }, update: {} });
    }
    await db.siteTermAlias.create({
      data: { platformId, kind: 'workFormat', sourceTerm: '対象形式', targetId: target }
    });
    const collected = await seedCollected('RJ01', { title: '採録の題名', workFormat: '対象形式' });
    await seedContent('RJ01', { title: '人が付けた題名', ...contentData });
    const [row] = await buildApplyPlan(db, {
      ids: [collected.id],
      options: { fields: ALL_FIELDS, overwrite: true }
    });
    return row;
  }

  it.each(['image', 'article'])(
    'アップロード済みの manga は %s へ変えない（他の項目は反映する）',
    async (target) => {
      const row = await planWithFormat(target, { path: 'contents/a.cbz' });
      expect(row?.write.update?.contentTypeId).toBeUndefined();
      expect(row?.plan.changes.find((c) => c.key === 'contentType')).toBeUndefined();
      expect(row?.write.update?.title).toBe('採録の題名');
      expect(row?.plan.notes.join('')).toContain('作品形式');
    }
  );

  it('アップロード済みの manga → cg は変える', async () => {
    const row = await planWithFormat('cg', { path: 'contents/a.cbz' });
    expect(row?.write.update?.contentTypeId).toBe('cg');
    expect(row?.plan.changes.find((c) => c.key === 'contentType')).toBeDefined();
  });

  it('未アップロードの manga → image は変える（同グループ）', async () => {
    const row = await planWithFormat('image', {});
    expect(row?.write.update?.contentTypeId).toBe('image');
  });
});

describe('buildApplyPlan - 件数', () => {
  it('500 件を 1 回で計画できる（SQLite の変数上限に当たらない）', async () => {
    const count = 500;
    await db.content.createMany({
      data: Array.from({ length: count }, (_, i) => ({
        title: '',
        contentTypeId: 'manga',
        platformId,
        externalId: `BULK-${i}`
      }))
    });
    await db.collectedMetadata.createMany({
      data: Array.from({ length: count }, (_, i) => ({
        platformId,
        externalId: `BULK-${i}`,
        url: `https://example.test/bulk-${i}`,
        payload: JSON.stringify({ title: `採録${i}`, creators: [], tagNames: [] }),
        missing: '[]',
        moduleVersion: 1,
        collectedAt: new Date('2026-09-01T00:00:00.000Z')
      }))
    });

    const ids = await loadApplyTargetIds(db, {});
    const planned = await buildApplyPlan(db, { ids, options: DEFAULT_OPTIONS });

    expect(ids).toHaveLength(count);
    expect(planned).toHaveLength(count);
  }, 60000);
});
