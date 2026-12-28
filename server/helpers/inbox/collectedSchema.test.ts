// @vitest-environment node
import { describe, it, expect } from 'vitest';
import {
  COLLECTED_LIMITS,
  collectedEnvelopeSchema,
  collectedPayloadSchema
} from './collectedSchema';
import { ARTICLE_BODY_MAX } from '../contentArticle/articleLimits';

/**
 * 採録の受け皿へ投函されるボディの検証。
 *
 * テストデータに実在のサービス名は書かない（スキーマ側と同じ制約）。
 * platform は Platform マスタの name と後段で突き合わせる単なる文字列なので、
 * `example-store` のような架空の名前で十分テストできる。
 */

/** 最小限の有効な封筒。各テストで必要なキーだけ上書きして使う */
function envelope(over: Record<string, unknown> = {}) {
  return {
    platform: 'example-store',
    externalId: 'ITEM0001',
    url: 'https://store.example.com/items/ITEM0001',
    moduleVersion: 3,
    collectedAt: '2026-08-23T12:34:56.789Z',
    payload: { title: '作品タイトル' },
    ...over
  };
}

/** 長さ n の ASCII 文字列 */
function long(n: number): string {
  return 'a'.repeat(n);
}

describe('collectedEnvelopeSchema 正常系', () => {
  it('最小限の封筒を受理する', () => {
    const parsed = collectedEnvelopeSchema.parse(envelope());
    expect(parsed.platform).toBe('example-store');
    expect(parsed.externalId).toBe('ITEM0001');
    expect(parsed.moduleVersion).toBe(3);
    expect(parsed.payload.title).toBe('作品タイトル');
  });

  it('payload が空でも受理する（1件も取れなかった採録も投函させる）', () => {
    // 取れなかったこと自体が「サイトの改装 / モジュールの故障」の証拠なので、
    // 受け取って missing と一緒に記録できないと壊れた時期の切り分けができない
    const parsed = collectedEnvelopeSchema.parse(envelope({ payload: {} }));
    expect(parsed.payload.creators).toEqual([]);
    expect(parsed.payload.tagNames).toEqual([]);
  });

  it('missing の既定値は空配列', () => {
    expect(collectedEnvelopeSchema.parse(envelope()).missing).toEqual([]);
  });

  it('missing に項目名を並べられる', () => {
    const parsed = collectedEnvelopeSchema.parse(envelope({ missing: ['title', 'releaseDate'] }));
    expect(parsed.missing).toEqual(['title', 'releaseDate']);
  });

  it('全項目を埋めた封筒を受理する', () => {
    const parsed = collectedEnvelopeSchema.parse(
      envelope({
        missing: ['publisher'],
        payload: {
          title: 'タイトル',
          altTitle: '別タイトル',
          primaryCreator: 'サークル名',
          creators: [{ name: '作者A', sourceRole: 'illustrator' }],
          tagNames: ['タグ1', 'タグ2'],
          publisher: '出版社',
          seriesName: 'シリーズ',
          volNumber: 2,
          releaseDate: '2026-08-01',
          price: 1100,
          currency: 'JPY',
          description: '説明文',
          thumbnailUrl: 'https://img.example.com/a.jpg',
          ageRating: '全年齢',
          workFormat: 'ボイス・ASMR',
          extra: { fileSizeMb: 320, genres: ['g1', 'g2'] }
        }
      })
    );
    expect(parsed.payload.creators).toEqual([{ name: '作者A', sourceRole: 'illustrator' }]);
    expect(parsed.payload.ageRating).toBe('全年齢');
    expect(parsed.payload.workFormat).toBe('ボイス・ASMR');
    expect(parsed.payload.extra).toEqual({
      fileSizeMb: 320,
      genres: ['g1', 'g2']
    });
  });
});

describe('ageRating / workFormat', () => {
  it('サイトの表記のまま受理する（正規化・翻訳はしない）', () => {
    const parsed = collectedPayloadSchema.parse({ ageRating: 'R18', workFormat: '漫画' });
    expect(parsed.ageRating).toBe('R18');
    expect(parsed.workFormat).toBe('漫画');
  });

  it('省略できる', () => {
    const parsed = collectedPayloadSchema.parse({});
    expect(parsed.ageRating).toBeUndefined();
    expect(parsed.workFormat).toBeUndefined();
  });

  it('shortText 上限まで', () => {
    expect(
      collectedPayloadSchema.safeParse({ ageRating: long(COLLECTED_LIMITS.shortText) }).success
    ).toBe(true);
    expect(
      collectedPayloadSchema.safeParse({ ageRating: long(COLLECTED_LIMITS.shortText + 1) }).success
    ).toBe(false);
    expect(
      collectedPayloadSchema.safeParse({ workFormat: long(COLLECTED_LIMITS.shortText) }).success
    ).toBe(true);
    expect(
      collectedPayloadSchema.safeParse({ workFormat: long(COLLECTED_LIMITS.shortText + 1) }).success
    ).toBe(false);
  });

  it('trim + NFC される', () => {
    const nfd = 'ボイス・ASMR'.normalize('NFD');
    const nfc = 'ボイス・ASMR'.normalize('NFC');
    expect(nfd).not.toBe(nfc);
    expect(collectedPayloadSchema.parse({ workFormat: `  ${nfd}  ` }).workFormat).toBe(nfc);
  });
});

describe('requiredFee', () => {
  it('金額と通貨を受理し、通貨は大文字へ寄せる', () => {
    const parsed = collectedPayloadSchema.parse({ requiredFee: { amount: 500, currency: 'jpy' } });
    expect(parsed.requiredFee).toEqual({ amount: 500, currency: 'JPY' });
  });

  it('省略できる。0 円も受理する', () => {
    expect(collectedPayloadSchema.parse({}).requiredFee).toBeUndefined();
    expect(
      collectedPayloadSchema.safeParse({ requiredFee: { amount: 0, currency: 'JPY' } }).success
    ).toBe(true);
  });

  it.each([
    ['負の金額', { amount: -1, currency: 'JPY' }],
    ['小数', { amount: 1.5, currency: 'JPY' }],
    ['通貨なし', { amount: 100 }],
    ['金額なし', { currency: 'JPY' }],
    ['不正な通貨', { amount: 100, currency: '¥' }],
    ['未知キー', { amount: 100, currency: 'JPY', plan: 'x' }]
  ])('%s は失敗する', (_label, requiredFee) => {
    expect(collectedPayloadSchema.safeParse({ requiredFee }).success).toBe(false);
  });
});

describe('requiredFee の桁数（通貨と組）', () => {
  const ok = (amount: number, currency: string) =>
    collectedPayloadSchema.safeParse({ requiredFee: { amount, currency } }).success;

  it('USD 3.5 は通り、USD 3.555 / JPY 500.5 は弾き、JPY 500 は通る', () => {
    expect(ok(3.5, 'USD')).toBe(true);
    expect(ok(3.555, 'USD')).toBe(false);
    expect(ok(500.5, 'JPY')).toBe(false);
    expect(ok(500, 'JPY')).toBe(true);
  });
});

describe('必須欄', () => {
  it.each(['platform', 'externalId', 'url', 'moduleVersion', 'collectedAt', 'payload'])(
    '%s が無いと失敗する',
    (key) => {
      const body = envelope();
      delete (body as Record<string, unknown>)[key];
      expect(collectedEnvelopeSchema.safeParse(body).success).toBe(false);
    }
  );

  it('platform / externalId は空文字を拒否する', () => {
    // 空文字を通すと Platform マスタの引き当ても重複判定も成立しない
    expect(collectedEnvelopeSchema.safeParse(envelope({ platform: '   ' })).success).toBe(false);
    expect(collectedEnvelopeSchema.safeParse(envelope({ externalId: '' })).success).toBe(false);
  });

  it('エラーメッセージは日本語で返る', () => {
    const result = collectedEnvelopeSchema.safeParse(envelope({ platform: 123 }));
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toContain('platform');
  });
});

describe('未知キー', () => {
  it('封筒の未知キーを弾く', () => {
    const result = collectedEnvelopeSchema.safeParse(envelope({ collectorNote: 'x' }));
    expect(result.success).toBe(false);
  });

  it('payload の未知キーを弾く（黙って捨てない）', () => {
    // サイト固有の項目は extra に入れる約束。payload 直下に置かれたものを
    // strip すると、拡張側は「送れた」と思ったまま値だけが消える
    const result = collectedEnvelopeSchema.safeParse(
      envelope({ payload: { title: 'a', siteSpecificFlag: 'R18' } })
    );
    expect(result.success).toBe(false);
    expect(JSON.stringify(result.error?.issues)).toContain('siteSpecificFlag');
  });

  it('creators の未知キーを弾く', () => {
    const result = collectedPayloadSchema.safeParse({
      creators: [{ name: 'A', sourceRole: 'aut', roleId: 'author' }]
    });
    expect(result.success).toBe(false);
  });

  it('サイト固有の項目は extra に入れれば通る', () => {
    const result = collectedPayloadSchema.safeParse({ title: 'a', extra: { ageRating: 'R18' } });
    expect(result.success).toBe(true);
  });
});

describe('文字列の上限', () => {
  it.each([
    'title',
    'altTitle',
    'primaryCreator',
    'primaryCreatorExternalId',
    'publisherExternalId',
    'publisher',
    'seriesName'
  ])('%s は shortText 上限まで', (key) => {
    const ok = { [key]: long(COLLECTED_LIMITS.shortText) };
    const ng = { [key]: long(COLLECTED_LIMITS.shortText + 1) };
    expect(collectedPayloadSchema.safeParse(ok).success).toBe(true);
    expect(collectedPayloadSchema.safeParse(ng).success).toBe(false);
  });

  it('platform / externalId も shortText 上限まで', () => {
    const over = long(COLLECTED_LIMITS.shortText + 1);
    expect(collectedEnvelopeSchema.safeParse(envelope({ platform: over })).success).toBe(false);
    expect(collectedEnvelopeSchema.safeParse(envelope({ externalId: over })).success).toBe(false);
  });

  it('url は url 上限まで', () => {
    const base = 'https://store.example.com/';
    const ok = base + long(COLLECTED_LIMITS.url - base.length);
    expect(collectedEnvelopeSchema.safeParse(envelope({ url: ok })).success).toBe(true);
    expect(collectedEnvelopeSchema.safeParse(envelope({ url: ok + 'a' })).success).toBe(false);
  });

  it('description は description 上限まで', () => {
    expect(
      collectedPayloadSchema.safeParse({ description: long(COLLECTED_LIMITS.description) }).success
    ).toBe(true);
    expect(
      collectedPayloadSchema.safeParse({ description: long(COLLECTED_LIMITS.description + 1) })
        .success
    ).toBe(false);
  });

  it('articleBody は ARTICLE_BODY_MAX まで', () => {
    expect(collectedPayloadSchema.safeParse({ articleBody: long(ARTICLE_BODY_MAX) }).success).toBe(
      true
    );
    expect(
      collectedPayloadSchema.safeParse({ articleBody: long(ARTICLE_BODY_MAX + 1) }).success
    ).toBe(false);
  });

  it('articleBody は前後の空白を落とさず、空白だけは弾き、NFC にそろえる', () => {
    const kept = collectedPayloadSchema.parse({ articleBody: '  # 見出し\n\n本文\n' });
    expect(kept.articleBody).toBe('  # 見出し\n\n本文\n');
    expect(collectedPayloadSchema.safeParse({ articleBody: ' \n\t ' }).success).toBe(false);
    expect(collectedPayloadSchema.safeParse({ articleBody: '' }).success).toBe(false);
    // 「か」+ 結合濁点 → 「が」
    expect(collectedPayloadSchema.parse({ articleBody: 'か\u3099' }).articleBody).toBe('\u304C');
  });

  it('creators の name / sourceRole も shortText 上限まで', () => {
    const over = long(COLLECTED_LIMITS.shortText + 1);
    expect(
      collectedPayloadSchema.safeParse({ creators: [{ name: over, sourceRole: 'a' }] }).success
    ).toBe(false);
    expect(
      collectedPayloadSchema.safeParse({ creators: [{ name: 'a', sourceRole: over }] }).success
    ).toBe(false);
  });

  it('タグ名も shortText 上限まで', () => {
    expect(
      collectedPayloadSchema.safeParse({ tagNames: [long(COLLECTED_LIMITS.shortText + 1)] }).success
    ).toBe(false);
  });
});

describe('配列の上限', () => {
  it('creators は arrayItems 上限まで', () => {
    const one = { name: 'A', sourceRole: 'r' };
    const ok = Array.from({ length: COLLECTED_LIMITS.arrayItems }, () => one);
    expect(collectedPayloadSchema.safeParse({ creators: ok }).success).toBe(true);
    expect(collectedPayloadSchema.safeParse({ creators: [...ok, one] }).success).toBe(false);
  });

  it('tagNames は arrayItems 上限まで', () => {
    const ok = Array.from({ length: COLLECTED_LIMITS.arrayItems }, (_, i) => `t${i}`);
    expect(collectedPayloadSchema.safeParse({ tagNames: ok }).success).toBe(true);
    expect(collectedPayloadSchema.safeParse({ tagNames: [...ok, 'x'] }).success).toBe(false);
  });

  it('missing は missingItems 上限まで', () => {
    const ok = Array.from({ length: COLLECTED_LIMITS.missingItems }, (_, i) => `f${i}`);
    expect(collectedEnvelopeSchema.safeParse(envelope({ missing: ok })).success).toBe(true);
    expect(collectedEnvelopeSchema.safeParse(envelope({ missing: [...ok, 'x'] })).success).toBe(
      false
    );
  });
});

describe('extra', () => {
  it('文字列 / 数値 / 文字列配列を受け付ける', () => {
    const result = collectedPayloadSchema.safeParse({
      extra: { a: 'text', b: 12.5, c: ['x', 'y'] }
    });
    expect(result.success).toBe(true);
  });

  it('真偽値・入れ子オブジェクト・null を拒否する', () => {
    // 素通しとはいえ形は決める。任意 JSON を許すと表示側で型分岐が破綻する
    expect(collectedPayloadSchema.safeParse({ extra: { a: true } }).success).toBe(false);
    expect(collectedPayloadSchema.safeParse({ extra: { a: { b: 1 } } }).success).toBe(false);
    expect(collectedPayloadSchema.safeParse({ extra: { a: null } }).success).toBe(false);
  });

  it('NaN / Infinity を拒否する', () => {
    expect(collectedPayloadSchema.safeParse({ extra: { a: Number.NaN } }).success).toBe(false);
    expect(
      collectedPayloadSchema.safeParse({ extra: { a: Number.POSITIVE_INFINITY } }).success
    ).toBe(false);
  });

  it('キー数は extraKeys 上限まで', () => {
    const build = (n: number) =>
      Object.fromEntries(Array.from({ length: n }, (_, i) => [`k${i}`, 'v']));
    expect(
      collectedPayloadSchema.safeParse({ extra: build(COLLECTED_LIMITS.extraKeys) }).success
    ).toBe(true);
    expect(
      collectedPayloadSchema.safeParse({ extra: build(COLLECTED_LIMITS.extraKeys + 1) }).success
    ).toBe(false);
  });

  it('キー名は extraKeyLength 上限まで', () => {
    expect(
      collectedPayloadSchema.safeParse({ extra: { [long(COLLECTED_LIMITS.extraKeyLength)]: 'v' } })
        .success
    ).toBe(true);
    expect(
      collectedPayloadSchema.safeParse({
        extra: { [long(COLLECTED_LIMITS.extraKeyLength + 1)]: 'v' }
      }).success
    ).toBe(false);
  });

  it('値の文字列は extraValue 上限まで', () => {
    expect(
      collectedPayloadSchema.safeParse({ extra: { a: long(COLLECTED_LIMITS.extraValue) } }).success
    ).toBe(true);
    expect(
      collectedPayloadSchema.safeParse({ extra: { a: long(COLLECTED_LIMITS.extraValue + 1) } })
        .success
    ).toBe(false);
  });

  it('配列値の要素数は extraArrayItems 上限まで', () => {
    const ok = Array.from({ length: COLLECTED_LIMITS.extraArrayItems }, () => 'v');
    expect(collectedPayloadSchema.safeParse({ extra: { a: ok } }).success).toBe(true);
    expect(collectedPayloadSchema.safeParse({ extra: { a: [...ok, 'v'] } }).success).toBe(false);
  });
});

describe('日付', () => {
  it('releaseDate は YYYY-MM-DD だけを受け付ける', () => {
    expect(collectedPayloadSchema.safeParse({ releaseDate: '2026-08-01' }).success).toBe(true);
    expect(collectedPayloadSchema.safeParse({ releaseDate: '2026-8-1' }).success).toBe(false);
    expect(collectedPayloadSchema.safeParse({ releaseDate: '2026/08/01' }).success).toBe(false);
    expect(collectedPayloadSchema.safeParse({ releaseDate: '2026-08-01T00:00:00Z' }).success).toBe(
      false
    );
  });

  it('releaseDate は暦上存在しない日を拒否する', () => {
    // 形だけ合った 2026-02-30 を素通しすると保存時に落ちる
    expect(collectedPayloadSchema.safeParse({ releaseDate: '2026-02-30' }).success).toBe(false);
    expect(collectedPayloadSchema.safeParse({ releaseDate: '2026-13-01' }).success).toBe(false);
  });

  it('releasedAt はオフセット付きの日時を受け付ける（Z / +09:00 / 小数秒）', () => {
    for (const v of [
      '2026-09-20T14:59:00Z',
      '2023-10-17T23:52:41+09:00',
      '2023-10-17T23:52:41.123+09:00'
    ]) {
      expect(collectedPayloadSchema.safeParse({ releasedAt: v }).success).toBe(true);
    }
  });

  // collectedAt と同じ形にそろえる。秒の分からないサイトは拡張が :00 を付ける
  it('releasedAt は秒を省いた形を拒否する', () => {
    expect(collectedPayloadSchema.safeParse({ releasedAt: '2023-10-17T23:52+09:00' }).success).toBe(
      false
    );
  });

  // サイトがタイムゾーンを書かないとき、推定で 9 時間ずれた値を入れない（拡張がサイトの地域を確かめて付ける）
  it('releasedAt はオフセットの無い値・日付だけの値を拒否する', () => {
    expect(collectedPayloadSchema.safeParse({ releasedAt: '2023-10-17T23:52:41' }).success).toBe(
      false
    );
    expect(collectedPayloadSchema.safeParse({ releasedAt: '2023-10-17' }).success).toBe(false);
    expect(collectedPayloadSchema.safeParse({ releasedAt: '2023-10-17 23:52:41' }).success).toBe(
      false
    );
  });

  // 購入履歴に時刻を出さないサイトがある。時刻を作らせず、日付だけで受ける（§23）
  it('purchase.purchasedAt は日付だけ（時刻不明）かオフセット付きの日時を受ける', () => {
    const buy = (purchasedAt: string) =>
      collectedEnvelopeSchema.safeParse(
        envelope({ purchase: { purchasedAt, price: 1188, currency: 'JPY' } })
      ).success;
    expect(buy('2026-03-01')).toBe(true);
    expect(buy('2026-03-01T13:24:00+09:00')).toBe(true);
    expect(buy('2026-03-01T04:24:00.123Z')).toBe(true);
    expect(buy('2026-02-30')).toBe(false);
    expect(buy('2026-03-01 13:24')).toBe(false);
    expect(buy('2026-03-01T13:24:00')).toBe(false);
  });

  it('releasedAt は書かれたまま保つ（UTC へ直すのは作品へ書く時）', () => {
    const parsed = collectedPayloadSchema.parse({ releasedAt: '2023-10-17T23:52:41+09:00' });
    expect(parsed.releasedAt).toBe('2023-10-17T23:52:41+09:00');
  });

  it('collectedAt は ISO 8601 の日時（Z / オフセット付き）を受け付ける', () => {
    expect(
      collectedEnvelopeSchema.safeParse(envelope({ collectedAt: '2026-08-23T12:34:56.789Z' }))
        .success
    ).toBe(true);
    expect(
      collectedEnvelopeSchema.safeParse(envelope({ collectedAt: '2026-08-23T12:34:56+09:00' }))
        .success
    ).toBe(true);
  });

  it('collectedAt はタイムゾーンの無い文字列・日付だけを拒否する', () => {
    // オフセットが無いと「いつ採録したか」がサーバの地域依存になる
    expect(
      collectedEnvelopeSchema.safeParse(envelope({ collectedAt: '2026-08-23T12:34:56' })).success
    ).toBe(false);
    expect(collectedEnvelopeSchema.safeParse(envelope({ collectedAt: '2026-08-23' })).success).toBe(
      false
    );
    expect(collectedEnvelopeSchema.safeParse(envelope({ collectedAt: 'yesterday' })).success).toBe(
      false
    );
  });

  it('collectedAt は文字列のまま返す（再投函できる形を保つ）', () => {
    const parsed = collectedEnvelopeSchema.parse(envelope());
    expect(parsed.collectedAt).toBe('2026-08-23T12:34:56.789Z');
  });
});

describe('数値', () => {
  it('moduleVersion は 0 以上の整数', () => {
    expect(collectedEnvelopeSchema.safeParse(envelope({ moduleVersion: 0 })).success).toBe(true);
    expect(collectedEnvelopeSchema.safeParse(envelope({ moduleVersion: -1 })).success).toBe(false);
    expect(collectedEnvelopeSchema.safeParse(envelope({ moduleVersion: 1.5 })).success).toBe(false);
  });

  it('price は 0 以上', () => {
    expect(collectedPayloadSchema.safeParse({ price: 0 }).success).toBe(true);
    expect(collectedPayloadSchema.safeParse({ price: -1 }).success).toBe(false);
  });

  it('price は NaN / Infinity を拒否する', () => {
    expect(collectedPayloadSchema.safeParse({ price: Number.NaN }).success).toBe(false);
    expect(collectedPayloadSchema.safeParse({ price: Number.POSITIVE_INFINITY }).success).toBe(
      false
    );
  });

  it('volNumber は小数を許す（1.5 巻のような分冊があるため）', () => {
    expect(collectedPayloadSchema.safeParse({ volNumber: 1.5 }).success).toBe(true);
    expect(collectedPayloadSchema.safeParse({ volNumber: -1 }).success).toBe(false);
  });
});

describe('currency', () => {
  it('小文字は大文字へ寄せる', () => {
    expect(collectedPayloadSchema.parse({ currency: 'jpy' }).currency).toBe('JPY');
  });

  it('ISO 4217 の3文字コード以外を拒否する', () => {
    // 記号や通貨名を通すと PriceRecord.currency と突き合わせられない
    expect(collectedPayloadSchema.safeParse({ currency: '¥' }).success).toBe(false);
    expect(collectedPayloadSchema.safeParse({ currency: 'JPYEN' }).success).toBe(false);
  });
});

describe('URL', () => {
  it('http / https 以外を拒否する', () => {
    expect(
      collectedEnvelopeSchema.safeParse(envelope({ url: 'javascript:alert(1)' })).success
    ).toBe(false);
    expect(
      collectedEnvelopeSchema.safeParse(envelope({ url: 'data:text/html,<script>' })).success
    ).toBe(false);
  });

  it('thumbnailUrl も http / https だけ', () => {
    // <img src> に入るため data: / javascript: を通さない
    expect(
      collectedPayloadSchema.safeParse({ thumbnailUrl: 'https://img.example.com/a.jpg' }).success
    ).toBe(true);
    expect(collectedPayloadSchema.safeParse({ thumbnailUrl: 'javascript:alert(1)' }).success).toBe(
      false
    );
  });

  it('ホスト名は小文字へ寄せる（同じ商品ページを別物と数えないため）', () => {
    const parsed = collectedEnvelopeSchema.parse(
      envelope({ url: 'https://Store.Example.com/items/A1' })
    );
    expect(parsed.url).toBe('https://store.example.com/items/A1');
  });
});

describe('文字列の正規化', () => {
  it('前後の空白を落とす', () => {
    expect(collectedPayloadSchema.parse({ title: '  タイトル  ' }).title).toBe('タイトル');
  });

  it('空白だけの任意欄は拒否する（空文字で埋めない）', () => {
    // 取れなかったならキーを省いて missing に載せる約束。空文字で来ると
    // 「空タイトルの作品」がそのまま作られてしまう
    expect(collectedPayloadSchema.safeParse({ title: '   ' }).success).toBe(false);
  });

  it('NFC へ正規化する（マスタ名の突き合わせを揃えるため）', () => {
    // 濁点が分解された NFD の文字列を NFC へ寄せる。リテラル直書きは編集経路で NFC 化され
    // 得るので実行時に構築し、前提（両者が別物であること）もアサーションで明示する
    const nfd = 'バラード'.normalize('NFD');
    const nfc = 'バラード'.normalize('NFC');
    expect(nfd).not.toBe(nfc);
    expect(collectedPayloadSchema.parse({ title: nfd }).title).toBe(nfc);
  });

  it('タグ名・作者名も trim + NFC される', () => {
    const parsed = collectedPayloadSchema.parse({
      tagNames: ['  タグ  '],
      creators: [{ name: '  作者  ', sourceRole: '  role  ' }]
    });
    expect(parsed.tagNames).toEqual(['タグ']);
    expect(parsed.creators[0]).toEqual({ name: '作者', sourceRole: 'role' });
  });
});

describe('files（実体ファイルの宣言）', () => {
  // 検証の詳細（kind ごとの上限・sha256 の形など）は
  // ./files/collectedFilesSchema.test.ts で網羅する。ここでは封筒への配線だけを確認する

  it('省略できる（実体を持たない採録も引き続き許す）', () => {
    const parsed = collectedEnvelopeSchema.parse(envelope());
    expect(parsed.files).toBeUndefined();
  });

  it('images の宣言を受理する', () => {
    const parsed = collectedEnvelopeSchema.parse(
      envelope({
        files: {
          kind: 'images',
          items: [
            { bytes: 100, sha256: 'a'.repeat(64) },
            { bytes: 200, sha256: 'b'.repeat(64) }
          ]
        }
      })
    );
    expect(parsed.files).toEqual({
      kind: 'images',
      items: [
        { bytes: 100, sha256: 'a'.repeat(64) },
        { bytes: 200, sha256: 'b'.repeat(64) }
      ]
    });
  });

  it('text の宣言を受理する', () => {
    const parsed = collectedEnvelopeSchema.parse(
      envelope({ files: { kind: 'text', items: [{ bytes: 100, sha256: 'a'.repeat(64) }] } })
    );
    expect(parsed.files).toMatchObject({ kind: 'text' });
  });

  it('files 内の不正（未知の kind）は封筒ごと拒否する', () => {
    const result = collectedEnvelopeSchema.safeParse(
      envelope({ files: { kind: 'movie', items: [{ bytes: 100, sha256: 'a'.repeat(64) }] } })
    );
    expect(result.success).toBe(false);
  });

  it('files 内の不正（0件の items）は封筒ごと拒否する', () => {
    const result = collectedEnvelopeSchema.safeParse(
      envelope({ files: { kind: 'images', items: [] } })
    );
    expect(result.success).toBe(false);
  });
});

describe('primaryCreatorExternalId', () => {
  it('trim + NFC され、決済の payee.externalId と同じ正規化になる', () => {
    const parsed = collectedPayloadSchema.parse({ primaryCreatorExternalId: ' e\u0301 ' });
    expect(parsed.primaryCreatorExternalId).toBe('\u00e9');
  });

  it('省略できる / 空は弾く', () => {
    expect(collectedPayloadSchema.parse({}).primaryCreatorExternalId).toBeUndefined();
    expect(collectedPayloadSchema.safeParse({ primaryCreatorExternalId: ' ' }).success).toBe(false);
  });
});

describe('publisherExternalId', () => {
  it('trim + NFC され、パブリッシャーのプロフィールの publisher.externalId と同じ正規化になる', () => {
    const parsed = collectedPayloadSchema.parse({ publisherExternalId: ' e\u0301 ' });
    expect(parsed.publisherExternalId).toBe('\u00e9');
  });

  it('省略できる / 空は弾く', () => {
    expect(collectedPayloadSchema.parse({}).publisherExternalId).toBeUndefined();
    expect(collectedPayloadSchema.safeParse({ publisherExternalId: ' ' }).success).toBe(false);
  });
});

describe('collectedEnvelopeSchema platformType', () => {
  it('省略できる（更新前の拡張を弾かない）', () => {
    expect(collectedEnvelopeSchema.safeParse(envelope()).success).toBe(true);
  });

  it.each(['purchase', 'subscription', 'social_media'])('%s を受理する', (platformType) => {
    expect(collectedEnvelopeSchema.parse(envelope({ platformType })).platformType).toBe(
      platformType
    );
  });

  it('表に無い値・文字列以外は拒否する', () => {
    for (const platformType of ['shop', 1, null]) {
      const r = collectedEnvelopeSchema.safeParse(envelope({ platformType }));
      expect(r.success).toBe(false);
    }
  });
});
