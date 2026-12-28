// @vitest-environment node
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import path from 'path';
import { createDb } from '../prismaClient';
import { saveCollected } from './saveCollected';
import type {
  CollectedEnvelope,
  CollectedPayload,
  CollectedPurchaseInput
} from './collectedSchema';

// platform を deleteMany するため専用 numbered DB を使う（共有 test.db だと他テストと並列衝突する）
const testDbPath = path.resolve(__dirname, '../../../prisma/test118.db');
const db = createDb(`file:${testDbPath}`);

// 濁点付き（プ）を含むので NFD にすると別文字列になる。NFC 照合のテストで使う
const PLATFORM = 'テストプラットフォーム'.normalize('NFC');
const EXTERNAL_ID = 'X0001';

// 採録時刻は日付を直に書いて決定的にする（new Date() の ms 差に依存させない）。
// envelope() の既定 collectedAt が BASE で、その前後を OLDER / NEWER に取る
const BASE = '2026-08-23T01:02:03.000Z';
const OLDER = '2026-08-20T01:02:03.000Z';
const NEWER = '2026-08-26T01:02:03.000Z';

function payload(over: Partial<CollectedPayload> = {}): CollectedPayload {
  return { title: '採録した作品', creators: [], tagNames: [], ...over };
}

function envelope(over: Partial<CollectedEnvelope> = {}): CollectedEnvelope {
  return {
    platform: PLATFORM,
    externalId: EXTERNAL_ID,
    url: 'https://example.com/work/X0001',
    moduleVersion: 3,
    collectedAt: BASE,
    missing: [],
    payload: payload(),
    ...over
  };
}

/** 必須項目が取れなかった投函（＝壊れた採録）。title を落として missing に載せる */
function brokenEnvelope(over: Partial<CollectedEnvelope> = {}): CollectedEnvelope {
  return envelope({ missing: ['title'], payload: payload({ title: undefined }), ...over });
}

/** 買った事実。3項目とも必須なので既定値を持たせて over で個別に上書きする */
function purchase(over: Partial<CollectedPurchaseInput> = {}): CollectedPurchaseInput {
  return { purchasedAt: '2026-01-25T15:06:00+09:00', price: 1188, currency: 'JPY', ...over };
}

const row = (id: number) => db.collectedMetadata.findUniqueOrThrow({ where: { id } });

beforeEach(async () => {
  await db.collectedMetadata.deleteMany();
  await db.platform.deleteMany();
  await db.platform.create({ data: { name: PLATFORM } });
});
afterAll(async () => {
  await db.$disconnect();
});

describe('saveCollected', () => {
  it('新規の採録を記録し、payload が JSON として往復する', async () => {
    const res = await saveCollected(db, envelope({ payload: payload({ tagNames: ['連載'] }) }));

    expect(res.outcome).toBe('created');
    const saved = await row(res.id);
    expect(JSON.parse(saved.payload)).toEqual({
      title: '採録した作品',
      creators: [],
      tagNames: ['連載']
    });
    expect(saved.externalId).toBe(EXTERNAL_ID);
    expect(saved.url).toBe('https://example.com/work/X0001');
    expect(saved.moduleVersion).toBe(3);
    expect(saved.missing).toBe('[]');
    // サムネイルの取得は別の段が行うので、投函時点では未設定
    expect(saved.thumbnailPath).toBeNull();
  });

  it('articleBody は payload の JSON に載って往復する', async () => {
    const res = await saveCollected(
      db,
      envelope({ payload: payload({ articleBody: '# 見出し\n\n本文' }) })
    );
    expect(JSON.parse((await row(res.id)).payload).articleBody).toBe('# 見出し\n\n本文');
  });

  it('同じ (platform, externalId) の再投函は上書きし、行を増やさない', async () => {
    const first = await saveCollected(db, envelope());
    const second = await saveCollected(
      db,
      envelope({ payload: payload({ title: '改題後' }), moduleVersion: 4 })
    );

    expect(second.outcome).toBe('updated');
    expect(second.id).toBe(first.id);
    expect(await db.collectedMetadata.count()).toBe(1);
    const saved = await row(second.id);
    expect(JSON.parse(saved.payload).title).toBe('改題後');
    expect(saved.moduleVersion).toBe(4);
  });

  describe('platform の解決', () => {
    it('未登録の platform 名は仮登録して受け、応答に platformProvisional: true を付ける', async () => {
      const res = await saveCollected(db, envelope({ platform: '知らないサイト' }));

      expect(res.outcome).toBe('created');
      expect(res.platformProvisional).toBe(true);
      const p = await db.platform.findUniqueOrThrow({ where: { name: '知らないサイト' } });
      expect(p).toMatchObject({
        provisional: true,
        sourceName: '知らないサイト',
        type: 'purchase'
      });
      expect(res.platformId).toBe(p.id);
      expect(await db.platform.count()).toBe(2);
      expect(await db.collectedMetadata.count()).toBe(1);
      await db.collectedMetadata.deleteMany();
      await db.platform.delete({ where: { id: p.id } });
    });

    it('platformType が送られれば、その種別で仮登録する（推定の purchase より優先）', async () => {
      const res = await saveCollected(
        db,
        envelope({ platform: 'SNS の新サイト', platformType: 'social_media' })
      );
      const p = await db.platform.findUniqueOrThrow({ where: { id: res.platformId } });
      expect(p).toMatchObject({ provisional: true, type: 'social_media' });
      await db.collectedMetadata.deleteMany();
      await db.platform.delete({ where: { id: p.id } });
    });

    it('登録済みの platform なら platformProvisional のキーを出さない', async () => {
      const res = await saveCollected(db, envelope());
      expect(res).not.toHaveProperty('platformProvisional');
    });

    it('NFD の platform 名でも NFC の既存マスタに一致する', async () => {
      const nfd = PLATFORM.normalize('NFD');
      expect(nfd).not.toBe(PLATFORM); // 前提: 分解形が元と別文字列であること

      const res = await saveCollected(db, envelope({ platform: nfd }));

      expect(res.outcome).toBe('created');
      expect(await db.platform.count()).toBe(1);
      const saved = await row(res.id);
      const platform = await db.platform.findUniqueOrThrow({ where: { name: PLATFORM } });
      expect(saved.platformId).toBe(platform.id);
    });
  });

  describe('上書きの規則（壊れた採録で成功を潰さない）', () => {
    it('壊れた採録は既存の成功した採録を上書きしない', async () => {
      const first = await saveCollected(db, envelope());

      const res = await saveCollected(db, brokenEnvelope({ moduleVersion: 9 }));

      expect(res.outcome).toBe('kept');
      expect(res.id).toBe(first.id);
      const saved = await row(first.id);
      // 1つも書き換わっていないこと（missing だけでなく本体も残っている）
      expect(JSON.parse(saved.payload).title).toBe('採録した作品');
      expect(saved.missing).toBe('[]');
      expect(saved.moduleVersion).toBe(3);
    });

    it('既存が無ければ壊れた採録も記録する（壊れていることを可視化するため）', async () => {
      const res = await saveCollected(db, brokenEnvelope());

      expect(res.outcome).toBe('created');
      const saved = await row(res.id);
      expect(JSON.parse(saved.missing)).toEqual(['title']);
    });

    it('既存も壊れていれば壊れた採録で上書きする（新しい方が実態に近い）', async () => {
      const first = await saveCollected(db, brokenEnvelope());

      const res = await saveCollected(
        db,
        brokenEnvelope({ missing: ['price'], payload: payload({ title: '部分的に取れた' }) })
      );

      expect(res.outcome).toBe('updated');
      expect(res.id).toBe(first.id);
      const saved = await row(first.id);
      expect(JSON.parse(saved.missing)).toEqual(['price']);
      expect(JSON.parse(saved.payload).title).toBe('部分的に取れた');
    });

    it('成功した採録は壊れた既存を上書きする（復旧できる）', async () => {
      const first = await saveCollected(db, brokenEnvelope());

      const res = await saveCollected(db, envelope());

      expect(res.outcome).toBe('updated');
      expect(res.id).toBe(first.id);
      const saved = await row(first.id);
      expect(saved.missing).toBe('[]');
    });
  });

  describe('上書きの規則（古い採録で新しい行を潰さない）', () => {
    // 拡張はオフライン中の採録をローカルへ溜めて後からまとめて投函するため、到着順は採録順と
    // 一致しない（複数端末から順不同に届くこともある）。1商品1行で履歴を持たないので、
    // 受信順で無条件に上書きすると古い姿が新しい姿を潰し、元に戻せない

    it('既存より古い採録は kept で、行の項目を1つも書き換えない', async () => {
      const first = await saveCollected(db, envelope());
      // thumbnailPath は saveCollected が触らない列。据え置きで消えないことまで見る
      await db.collectedMetadata.update({
        where: { id: first.id },
        data: { thumbnailPath: 'collected/1/X0001.png' }
      });

      const res = await saveCollected(
        db,
        envelope({
          collectedAt: OLDER,
          moduleVersion: 9,
          payload: payload({ title: '3日前のページの姿' })
        })
      );

      expect(res.outcome).toBe('kept');
      expect(res.id).toBe(first.id);
      const saved = await row(first.id);
      expect(JSON.parse(saved.payload).title).toBe('採録した作品');
      expect(saved.missing).toBe('[]');
      expect(saved.moduleVersion).toBe(3);
      expect(saved.thumbnailPath).toBe('collected/1/X0001.png');
      expect(saved.collectedAt.toISOString()).toBe(BASE);
    });

    it('同じ collectedAt の再送は上書きする（同じ姿の再投函を冪等に通す）', async () => {
      const first = await saveCollected(db, envelope());

      const res = await saveCollected(
        db,
        envelope({ collectedAt: BASE, payload: payload({ title: '同時刻の再送' }) })
      );

      expect(res.outcome).toBe('updated');
      expect(res.id).toBe(first.id);
      expect(JSON.parse((await row(first.id)).payload).title).toBe('同時刻の再送');
    });

    it('既存より新しい採録は上書きする', async () => {
      const first = await saveCollected(db, envelope());

      const res = await saveCollected(
        db,
        envelope({ collectedAt: NEWER, payload: payload({ title: '最新の姿' }) })
      );

      expect(res.outcome).toBe('updated');
      const saved = await row(first.id);
      expect(JSON.parse(saved.payload).title).toBe('最新の姿');
      expect(saved.collectedAt.toISOString()).toBe(NEWER);
    });

    it('古くかつ壊れた採録も kept', async () => {
      const first = await saveCollected(db, envelope());

      const res = await saveCollected(db, brokenEnvelope({ collectedAt: OLDER }));

      expect(res.outcome).toBe('kept');
      const saved = await row(first.id);
      expect(saved.missing).toBe('[]');
      expect(JSON.parse(saved.payload).title).toBe('採録した作品');
    });

    it('古い成功した採録は、壊れた既存行すら上書きしない（時刻の規則が missing の規則より先）', async () => {
      // 設計判断: 「成功しているなら壊れた行は直してよい」ではなく**据え置く**方に倒した。
      // 古い姿は成功していても現在のページの姿とは限らず、これを通すと「一番新しい姿が残る」
      // という不変条件が missing の状態次第で崩れる。壊れた行を直したければ拡張がそのページを
      // 採録し直せばよく、その投函は collectedAt が新しいので必ず通る（直前のテストが担保）
      const first = await saveCollected(db, brokenEnvelope());

      const res = await saveCollected(
        db,
        envelope({ collectedAt: OLDER, payload: payload({ title: '古いが取れていた姿' }) })
      );

      expect(res.outcome).toBe('kept');
      expect(res.id).toBe(first.id);
      const saved = await row(first.id);
      expect(JSON.parse(saved.missing)).toEqual(['title']);
      expect(JSON.parse(saved.payload).title).toBeUndefined();
    });
  });

  describe('購入列の書き込み規則（姿とは別の軸）', () => {
    // CollectedMetadata.purchasedAt/price/currency の3列。姿（payload等）とは上書きの
    // 規則が違い、姿の outcome（created/updated/kept）と独立に created/updated/none を返す

    it('purchase 付きの新規投函は購入列を書き、purchase は created', async () => {
      const res = await saveCollected(db, envelope({ purchase: purchase() }));

      expect(res.outcome).toBe('created');
      expect(res.purchase).toBe('created');
      const saved = await row(res.id);
      expect(saved.purchasedAt?.toISOString()).toBe(
        new Date('2026-01-25T15:06:00+09:00').toISOString()
      );
      expect(Number(saved.price)).toBe(1188);
      expect(saved.currency).toBe('JPY');
    });

    it('日付だけの購入日は暦の日付（UTC 0 時）で、時刻不明の印を付ける', async () => {
      const res = await saveCollected(
        db,
        envelope({ purchase: purchase({ purchasedAt: '2026-03-01' }) })
      );
      const saved = await row(res.id);
      expect(saved.purchasedAt?.toISOString()).toBe('2026-03-01T00:00:00.000Z');
      expect(saved.purchasedTimeKnown).toBe(false);
    });

    // 購入は無条件で後勝ち。送り直しで時刻が分かったら印も戻す
    it('日付だけの後に日時で送り直すと時刻ありに戻る', async () => {
      await saveCollected(db, envelope({ purchase: purchase({ purchasedAt: '2026-03-01' }) }));
      const res = await saveCollected(db, envelope({ purchase: purchase() }));
      const saved = await row(res.id);
      expect(saved.purchasedTimeKnown).toBe(true);
      expect(saved.purchasedAt?.toISOString()).toBe(
        new Date('2026-01-25T15:06:00+09:00').toISOString()
      );
    });

    it('purchase の無い投函は購入列に触れず、purchase は none', async () => {
      const res = await saveCollected(db, envelope());

      expect(res.purchase).toBe('none');
      const saved = await row(res.id);
      expect(saved.purchasedAt).toBeNull();
      expect(saved.price).toBeNull();
      expect(saved.currency).toBeNull();
    });

    it('既に購入がある行へ purchase 無しで再投函しても、既存の購入は残る（消さない）', async () => {
      const first = await saveCollected(db, envelope({ purchase: purchase() }));

      const res = await saveCollected(db, envelope({ payload: payload({ title: '改題後' }) }));

      expect(res.outcome).toBe('updated');
      expect(res.purchase).toBe('none');
      const saved = await row(first.id);
      expect(Number(saved.price)).toBe(1188);
    });

    it('2度目の purchase 付き投函は updated で、金額が書き換わる', async () => {
      await saveCollected(db, envelope({ purchase: purchase() }));

      const res = await saveCollected(db, envelope({ purchase: purchase({ price: 999 }) }));

      expect(res.purchase).toBe('updated');
      const saved = await row(res.id);
      expect(Number(saved.price)).toBe(999);
    });

    it('姿が kept（既存より古い採録）でも購入は無条件で書かれる', async () => {
      const first = await saveCollected(db, envelope());

      const res = await saveCollected(
        db,
        envelope({
          collectedAt: OLDER,
          payload: payload({ title: '古い姿' }),
          purchase: purchase()
        })
      );

      expect(res.outcome).toBe('kept');
      expect(res.purchase).toBe('created');
      const saved = await row(first.id);
      // 姿は据え置き
      expect(JSON.parse(saved.payload).title).toBe('採録した作品');
      // 購入だけ書かれた
      expect(Number(saved.price)).toBe(1188);
    });

    it('姿が kept（壊れた採録）でも購入は無条件で書かれる', async () => {
      const first = await saveCollected(db, envelope());

      const res = await saveCollected(db, brokenEnvelope({ purchase: purchase({ price: 2000 }) }));

      expect(res.outcome).toBe('kept');
      expect(res.purchase).toBe('created');
      const saved = await row(first.id);
      expect(saved.missing).toBe('[]');
      expect(Number(saved.price)).toBe(2000);
    });
  });

  describe('時刻', () => {
    it('collectedAt（採録時刻）と receivedAt（受信時刻）を別々に持つ', async () => {
      const before = Date.now();

      const res = await saveCollected(db, envelope({ collectedAt: '2020-01-02T03:04:05.000Z' }));

      const saved = await row(res.id);
      expect(saved.collectedAt.toISOString()).toBe('2020-01-02T03:04:05.000Z');
      // オフラインで溜めた採録を後から投函する経路があるため、受信時刻は「今」で別物になる
      expect(saved.receivedAt.getTime()).toBeGreaterThanOrEqual(before - 1000);
      expect(saved.receivedAt.getTime()).not.toBe(saved.collectedAt.getTime());
    });

    it('上書きすると receivedAt も届いた時刻へ進む', async () => {
      const first = await saveCollected(db, envelope());
      const old = new Date('2020-01-01T00:00:00.000Z');
      // @default(now()) は create にしか効かないので、進むことを見るには古い値を作って比べる
      await db.collectedMetadata.update({ where: { id: first.id }, data: { receivedAt: old } });

      await saveCollected(db, envelope({ payload: payload({ title: '改題後' }) }));

      const saved = await row(first.id);
      expect(saved.receivedAt.getTime()).toBeGreaterThan(old.getTime());
    });
  });

  describe('title 列（検索と並び順のための非正規化）', () => {
    // payload は JSON 文字列のままなので、題名で探すには列が要る。表示は payload を使い続ける
    it('payload.title を title 列に写し、無ければ null にする', async () => {
      const res = await saveCollected(
        db,
        envelope({ payload: payload({ title: '  魔女の旅  ' }) })
      );
      expect((await row(res.id)).title).toBe('  魔女の旅  ');

      const broken = await saveCollected(
        db,
        brokenEnvelope({ externalId: 'X0002', collectedAt: NEWER })
      );
      expect((await row(broken.id)).title).toBeNull();
    });

    // 姿の列グループなので、据え置き（kept）では書かない。購入だけ書く経路で題名が消えないこと
    it('kept のときは title を書き換えない', async () => {
      const first = await saveCollected(db, envelope({ payload: payload({ title: '新しい姿' }) }));
      const res = await saveCollected(
        db,
        envelope({
          collectedAt: OLDER,
          payload: payload({ title: '古い姿' }),
          purchase: purchase()
        })
      );
      expect(res.outcome).toBe('kept');
      expect((await row(first.id)).title).toBe('新しい姿');
    });
  });

  it('platform を消すと採録も道連れで消える（Cascade）', async () => {
    await saveCollected(db, envelope());

    await db.platform.delete({ where: { name: PLATFORM } });

    expect(await db.collectedMetadata.count()).toBe(0);
  });
});
