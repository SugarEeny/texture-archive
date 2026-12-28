import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildReadyCards, type ReadyInput } from './buildReadyCards';
import type { ExtractedMetadata } from './types';
import type { MetadataSelection } from './applyMetadataImport';
import { UNASSIGNED_ROLE } from './resolveCreatorRoles';

const METADATA: ExtractedMetadata = {
  source: 'collected',
  title: '作品名',
  creators: [
    { name: '声優A', sourceRole: 'CV' },
    { name: '声優B', sourceRole: 'Illustration' }
  ],
  tagNames: ['ASMR', 'メイド'],
  publisher: 'さんぷるサークル',
  seriesName: '魔女の旅',
  volNumber: 3,
  releaseDate: '2021-09-26',
  url: 'https://example.com/item/1',
  listPrice: { price: 1100, currency: 'JPY' },
  purchase: { price: 0, currency: 'JPY', purchasedAt: '2021-09-26T00:00:00.000Z' },
  thumbnailUrl: 'https://example.com/thumb.jpg',
  description: '紹介文です',
  articleBody: '本文\n\n![a](ta:images/1)\n![b](ta:images/2)\n[音](ta:audio/1)',
  workFormat: { name: 'ボイス・ASMR', contentTypeId: 'voice' },
  ageRating: { name: 'R18', maturityRatingId: 'adult' }
};

function baseSelection(overrides: Partial<MetadataSelection> = {}): MetadataSelection {
  return {
    title: true,
    titleSource: 'primary',
    primaryCreator: false,
    publisher: true,
    seriesName: true,
    volNumber: true,
    releaseDate: true,
    creators: [true, true],
    creatorRoles: ['author', 'illustrator'],
    tags: [
      { id: 1, name: 'ASMR' },
      { id: 2, name: 'メイド' }
    ],
    url: true,
    listPrice: true,
    purchase: true,
    thumbnail: true,
    description: true,
    articleBody: true,
    plan: true,
    contentType: true,
    maturityRating: true,
    ...overrides
  };
}

function baseInput(overrides: Partial<ReadyInput> = {}): ReadyInput {
  return {
    metadata: METADATA,
    target: 'main',
    selection: baseSelection(),
    current: {
      title: '',
      primaryCreatorName: '',
      seriesName: '',
      volNumber: '',
      releaseDate: '',
      url: ''
    },
    primaryCreatorLabel: 'パブリッシャー',
    releaseDateLabel: '発売日',
    showPublisher: true,
    creatorRoles: ['author', 'illustrator'],
    creatorTypes: [
      { id: 'author', name: '原作' },
      { id: 'illustrator', name: 'イラスト' }
    ],
    workFormatRow: {
      sourceTerm: 'ボイス・ASMR',
      value: 'voice',
      choices: [{ id: 'voice', name: '音声作品' }],
      checked: true
    },
    maturityRatingRow: {
      sourceTerm: 'R18',
      value: 'adult',
      choices: [{ id: 'adult', name: 'R18+' }],
      checked: true
    },
    ...overrides
  };
}

describe('buildReadyCards - プラン', () => {
  const PLAN_META = {
    ...METADATA,
    primaryCreator: '山田',
    primaryCreatorId: 21,
    plan: {
      creatorId: 21,
      name: 'スタンダード',
      fee: 500,
      currency: 'JPY',
      requiredFee: { amount: 300, currency: 'JPY' }
    }
  };

  it('「プラン: 名前（月額・必要額 以上）」のカードを plan の鍵で出す', () => {
    const cards = buildReadyCards(
      baseInput({ metadata: PLAN_META, selection: baseSelection({ primaryCreator: true }) })
    );
    const card = cards.find((c) => c.key === 'plan');
    expect(card).toEqual({
      key: 'plan',
      label: 'プラン',
      value: 'スタンダード（月額 500 JPY・必要額 300 JPY 以上）',
      checked: true,
      selectionKey: 'plan'
    });
  });

  it('作者の行を外すとカードも隠れる（入らないプランを見せない）', () => {
    const selection = baseSelection({ primaryCreator: false });
    const cards = buildReadyCards(baseInput({ metadata: PLAN_META, selection }));
    expect(cards.some((c) => c.key === 'plan')).toBe(false);
  });

  it('作者の行を外していても、作者欄が既に候補の作者で確定していればカードを出す', () => {
    const input = baseInput({
      metadata: PLAN_META,
      selection: baseSelection({ primaryCreator: false })
    });
    const filled = (id: number | null) => ({
      ...input,
      current: { ...input.current, primaryCreatorName: '山田', primaryCreatorId: id }
    });
    expect(buildReadyCards(filled(21)).some((c) => c.key === 'plan')).toBe(true);
    expect(buildReadyCards(filled(99)).some((c) => c.key === 'plan')).toBe(false);
  });

  it('候補が無ければカードを出さない', () => {
    expect(buildReadyCards(baseInput()).some((c) => c.key === 'plan')).toBe(false);
  });

  it('variant には出さない', () => {
    const cards = buildReadyCards(baseInput({ metadata: PLAN_META, target: 'variant' }));
    expect(cards.some((c) => c.key === 'plan')).toBe(false);
  });
});

describe('buildReadyCards', () => {
  it('並び順どおりに組み立てる', () => {
    const cards = buildReadyCards(baseInput());

    expect(cards.map((c) => c.key)).toEqual([
      'title',
      'publisher',
      'seriesName',
      'volNumber',
      'releaseDate',
      'url',
      'listPrice',
      'paidPrice',
      'thumbnail',
      'workFormat',
      'ageRating',
      'tags',
      'description',
      'articleBody',
      'creators'
    ]);
  });

  // シリーズ・巻数は「サークル」の直後（MetadataScalarSection.tsx と同じ並び）
  it('シリーズ・巻数はサークルの直後に並ぶ', () => {
    const cards = buildReadyCards(baseInput());
    const keys = cards.map((c) => c.key);

    expect(keys.indexOf('seriesName')).toBe(keys.indexOf('publisher') + 1);
    expect(keys.indexOf('volNumber')).toBe(keys.indexOf('seriesName') + 1);
    expect(cards.find((c) => c.key === 'seriesName')).toMatchObject({
      label: 'シリーズ',
      selectionKey: 'seriesName'
    });
    expect(cards.find((c) => c.key === 'volNumber')).toMatchObject({
      label: '巻数',
      selectionKey: 'volNumber'
    });
  });

  it('シリーズ・巻数は値が無ければ出ず、現在値があれば「現在値 → 新値」にする', () => {
    const withoutValues = buildReadyCards(
      baseInput({
        metadata: { source: 'audio', title: '曲名', creators: [], tagNames: [] },
        selection: baseSelection({ creators: [], tags: [] }),
        creatorRoles: []
      })
    );
    expect(withoutValues.some((c) => c.key === 'seriesName')).toBe(false);
    expect(withoutValues.some((c) => c.key === 'volNumber')).toBe(false);

    const withCurrent = buildReadyCards(
      baseInput({
        current: {
          title: '',
          primaryCreatorName: '',
          seriesName: '旧シリーズ名',
          volNumber: '2',
          releaseDate: '',
          url: ''
        }
      })
    );
    expect(withCurrent.find((c) => c.key === 'seriesName')?.value).toBe('旧シリーズ名 → 魔女の旅');
    expect(withCurrent.find((c) => c.key === 'volNumber')?.value).toBe('2 → 3');
  });

  it('variant ではクレジットとタグだけ出す', () => {
    const cards = buildReadyCards(baseInput({ target: 'variant' }));

    expect(cards.map((c) => c.key)).toEqual(['tags', 'creators']);
  });

  it('作品形式・年齢区分は解決済み（value あり）のときだけ出る', () => {
    const resolved = buildReadyCards(baseInput());
    expect(resolved.some((c) => c.key === 'workFormat')).toBe(true);
    expect(resolved.some((c) => c.key === 'ageRating')).toBe(true);

    const unresolved = buildReadyCards(
      baseInput({
        workFormatRow: {
          sourceTerm: 'ボイス・ASMR',
          value: '',
          choices: [{ id: 'voice', name: '音声作品' }],
          checked: false
        },
        maturityRatingRow: null
      })
    );
    expect(unresolved.some((c) => c.key === 'workFormat')).toBe(false);
    expect(unresolved.some((c) => c.key === 'ageRating')).toBe(false);
  });

  it('作品形式の value は「表記 → 解決先」', () => {
    const cards = buildReadyCards(baseInput());
    const workFormat = cards.find((c) => c.key === 'workFormat');
    expect(workFormat?.value).toBe('ボイス・ASMR → 音声作品');
  });

  it('タグは登録済みのものを件数付きで1カードにする', () => {
    const cards = buildReadyCards(baseInput());
    const tags = cards.find((c) => c.key === 'tags');
    expect(tags?.value).toBe('ASMR · メイド（2件）');
    expect(tags?.selectionKey).toBe('tags');
  });

  it('クレジットは対応表で引けたものだけを1カードにまとめる', () => {
    const cards = buildReadyCards(
      baseInput({
        creatorRoles: [UNASSIGNED_ROLE, 'illustrator']
      })
    );
    const creators = cards.find((c) => c.key === 'creators');
    expect(creators?.value).toBe('声優B〈イラスト〉');
  });

  it('チェックを外していても消えない（checked=false のまま残る）', () => {
    const cards = buildReadyCards(
      baseInput({
        selection: baseSelection({ creators: [false, true] })
      })
    );
    const creators = cards.find((c) => c.key === 'creators');
    expect(creators).toBeDefined();
    expect(creators?.checked).toBe(false);
    expect(creators?.value).toBe('声優A〈原作〉 · 声優B〈イラスト〉');
  });

  it('現在値がある項目は「現在値 → 新値」にする', () => {
    const cards = buildReadyCards(
      baseInput({
        current: {
          title: '仮タイトル',
          primaryCreatorName: '旧サークル',
          releaseDate: '',
          url: ''
        }
      })
    );
    expect(cards.find((c) => c.key === 'title')?.value).toBe('仮タイトル → 作品名');
    expect(cards.find((c) => c.key === 'publisher')?.value).toBe('旧サークル → さんぷるサークル');
  });

  // 時刻を出さないサイトの購入日（日付だけ）。西の端末でも前日にしない
  it('購入日が日付だけでも同じ支払日を添える', () => {
    vi.stubEnv('TZ', 'America/Los_Angeles');
    const cards = buildReadyCards(
      baseInput({
        metadata: {
          ...METADATA,
          purchase: { price: 0, currency: 'JPY', purchasedAt: '2021-09-26' }
        }
      })
    );
    expect(cards.find((c) => c.key === 'paidPrice')?.value).toBe('0 JPY · 2021/09/26 の支払額');
    vi.unstubAllEnvs();
  });

  it('購入価格は支払日を添える', () => {
    const cards = buildReadyCards(baseInput());
    expect(cards.find((c) => c.key === 'paidPrice')?.value).toBe('0 JPY · 2021/09/26 の支払額');
  });

  it('値の無い項目は出さない', () => {
    const cards = buildReadyCards(
      baseInput({
        metadata: {
          source: 'audio',
          title: '曲名',
          creators: [],
          tagNames: []
        },
        selection: baseSelection({ creators: [], tags: [] }),
        creatorRoles: [],
        workFormatRow: null,
        maturityRatingRow: null
      })
    );

    expect(cards.map((c) => c.key)).toEqual(['title']);
  });

  it('ファイル由来（サムネイル・購入無し）でも動く', () => {
    const cards = buildReadyCards(
      baseInput({
        metadata: {
          source: 'comicinfo',
          title: 'マンガ作品',
          creators: [{ name: '山田太郎', sourceRole: 'Writer' }],
          tagNames: ['ファンタジー'],
          publisher: 'さんぷる社',
          releaseDate: '2020-05-03'
        },
        selection: baseSelection({
          creators: [true],
          creatorRoles: ['author'],
          tags: [{ id: 3, name: 'ファンタジー' }]
        }),
        creatorRoles: ['author'],
        creatorTypes: [{ id: 'author', name: '原作' }],
        workFormatRow: null,
        maturityRatingRow: null
      })
    );

    expect(cards.map((c) => c.key)).toEqual([
      'title',
      'publisher',
      'releaseDate',
      'tags',
      'creators'
    ]);
  });

  // 呼び名は呼び出し側（プラットフォーム種別）が決める。buildReadyCards 自身は固定文言を持たない
  it('日付のラベルは呼び出し側が渡した呼び名をそのまま使う', () => {
    const purchase = buildReadyCards(baseInput({ releaseDateLabel: '発売日' }));
    expect(purchase.find((c) => c.key === 'releaseDate')?.label).toBe('発売日');

    const socialMedia = buildReadyCards(baseInput({ releaseDateLabel: '投稿日' }));
    expect(socialMedia.find((c) => c.key === 'releaseDate')?.label).toBe('投稿日');
  });

  it('selectionKey は各カードの反映先に対応する', () => {
    const cards = buildReadyCards(baseInput());
    const byKey = Object.fromEntries(cards.map((c) => [c.key, c.selectionKey]));

    expect(byKey.title).toBe('title');
    expect(byKey.publisher).toBe('publisher');
    expect(byKey.seriesName).toBe('seriesName');
    expect(byKey.volNumber).toBe('volNumber');
    expect(byKey.releaseDate).toBe('releaseDate');
    expect(byKey.url).toBe('url');
    expect(byKey.listPrice).toBe('listPrice');
    expect(byKey.paidPrice).toBe('purchase');
    expect(byKey.thumbnail).toBe('thumbnail');
    expect(byKey.workFormat).toBe('contentType');
    expect(byKey.ageRating).toBe('maturityRating');
    expect(byKey.tags).toBe('tags');
    expect(byKey.description).toBe('description');
    expect(byKey.articleBody).toBe('articleBody');
    expect(byKey.creators).toBe('creators');
  });

  describe('記事本文のカード', () => {
    const articleCard = (
      body: string | undefined,
      checked = true,
      articleRefLimits?: Partial<Record<'images' | 'audio' | 'video' | 'other', number>>
    ) =>
      buildReadyCards(
        baseInput({
          metadata: { ...METADATA, articleBody: body },
          selection: baseSelection({ articleBody: checked }),
          articleRefLimits
        })
      ).find((c) => c.key === 'articleBody');

    describe('束の枚数（articleRefLimits）が分かるとき', () => {
      const body =
        '![](ta:images/1)\n![](ta:images/3)\n![](ta:images/4)\n![](ta:audio/1)\n![](ta:video/1)';

      it('1 ≦ 位置 ≦ 束の数 の参照だけを数える', () => {
        expect(articleCard(body, true, { images: 3, audio: 1 })?.value).toBe(
          `${body.length} 文字 · 画像 2 件・音声 1 件を参照`
        );
      });

      it('束の無い種類（動画）の参照は数えない', () => {
        expect(articleCard(body, true, { images: 4 })?.value).not.toContain('動画');
      });

      it('範囲内の参照が 1 つも無ければ文字数だけ', () => {
        expect(articleCard('![](ta:images/9)', true, { images: 3 })?.value).toBe('16 文字');
        expect(articleCard('![](ta:images/1)', true, {})?.value).toBe('16 文字');
      });

      it('位置 0 は参照として数えない', () => {
        expect(articleCard('![](ta:images/0)', true, { images: 3 })?.value).toBe('16 文字');
      });
    });

    // 20 万文字の本文を描画のたびに解析し直さないため、ダイアログは 1 回だけ列挙して渡す
    it('articleRefs を渡されたら本文を解析し直さず、その列挙を数える', () => {
      const card = buildReadyCards(
        baseInput({
          metadata: { ...METADATA, articleBody: '参照の無い本文' },
          selection: baseSelection({ articleBody: true }),
          articleRefs: [
            { kind: 'images', position: 1 },
            { kind: 'images', position: 2 }
          ]
        })
      ).find((c) => c.key === 'articleBody');
      expect(card?.value).toBe('7 文字 · 画像 2 件を参照');
    });

    it('文字数と、参照の件数を種類ごとに出す', () => {
      expect(articleCard(METADATA.articleBody)).toEqual({
        key: 'articleBody',
        label: '記事本文',
        value: `${METADATA.articleBody?.length} 文字 · 画像 2 件・音声 1 件を参照`,
        checked: true,
        selectionKey: 'articleBody'
      });
    });

    it('種類は 画像 → 動画 → 音声 → その他 の順で、参照の無い種類は出さない', () => {
      const body = '![](ta:other/1)\n![](ta:audio/1)\n![](ta:video/1)\n![](ta:video/2)';
      expect(articleCard(body)?.value).toBe(
        `${body.length} 文字 · 動画 2 件・音声 1 件・その他 1 件を参照`
      );
    });

    it('参照が無ければ文字数だけ。3 桁区切り', () => {
      expect(articleCard('あ'.repeat(12345))?.value).toBe('12,345 文字');
    });

    it('チェック状態は選択に従い、本文が無ければ出さない', () => {
      expect(articleCard('本文', false)?.checked).toBe(false);
      expect(articleCard(undefined)).toBeUndefined();
    });

    it('variant では出さない', () => {
      const cards = buildReadyCards(baseInput({ target: 'variant' }));
      expect(cards.map((c) => c.key)).not.toContain('articleBody');
    });
  });
});

// mergedPrimaryEntity（購入ページの代表者1行化）の呼び出しを検算する。
// 旧 MetadataScalarSection.test.tsx から移設（コンポーネント自体は廃止）
describe('buildReadyCards - publisher の1行化', () => {
  it('publisher しか無ければ1行になり、選択キーは publisher', () => {
    const cards = buildReadyCards(
      baseInput({
        metadata: { source: 'collected', publisher: 'さんぷる社', creators: [], tagNames: [] },
        selection: baseSelection({ publisher: true, primaryCreator: false }),
        workFormatRow: null,
        maturityRatingRow: null
      })
    );
    const card = cards.find((c) => c.key === 'publisher');
    expect(card).toMatchObject({ value: 'さんぷる社', selectionKey: 'publisher', checked: true });
  });

  it('primaryCreator と publisher が同値なら1行にまとめ、重複させない', () => {
    const cards = buildReadyCards(
      baseInput({
        metadata: {
          source: 'collected',
          primaryCreator: 'サークルA',
          publisher: 'サークルA',
          creators: [],
          tagNames: []
        },
        selection: baseSelection({ publisher: true, primaryCreator: false }),
        workFormatRow: null,
        maturityRatingRow: null
      })
    );
    expect(cards.filter((c) => c.key === 'publisher')).toHaveLength(1);
    expect(cards.find((c) => c.key === 'publisher')?.value).toBe('サークルA');
  });

  // 採録では publisher にサークル名、primaryCreator にクレジット1人目（声優等）が入る。
  // 買い切りの欄に入れたいのは前者なので、異なれば publisher を採る
  it('primaryCreator と publisher が異なれば publisher だけを採る', () => {
    const cards = buildReadyCards(
      baseInput({
        metadata: {
          source: 'collected',
          primaryCreator: 'あかつきしおん',
          publisher: 'サークルA',
          creators: [],
          tagNames: []
        },
        selection: baseSelection({ publisher: true, primaryCreator: false }),
        workFormatRow: null,
        maturityRatingRow: null
      })
    );
    const card = cards.find((c) => c.key === 'publisher');
    expect(card?.value).toBe('サークルA');
    expect(card?.value).not.toContain('あかつきしおん');
  });

  it('出版社欄を持たないページ（showPublisher=false）では publisher を無視し primaryCreator を採る', () => {
    const cards = buildReadyCards(
      baseInput({
        metadata: {
          source: 'collected',
          primaryCreator: 'サークルA',
          publisher: 'DLsite',
          creators: [],
          tagNames: []
        },
        selection: baseSelection({ publisher: false, primaryCreator: true }),
        showPublisher: false,
        primaryCreatorLabel: '作者',
        workFormatRow: null,
        maturityRatingRow: null
      })
    );
    const card = cards.find((c) => c.key === 'publisher');
    expect(card).toMatchObject({
      label: '作者',
      value: 'サークルA',
      selectionKey: 'primaryCreator'
    });
  });
});

describe('buildReadyCards - 日付と日時', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('日時が届いたら端末の TZ で「YYYY/MM/DD HH:mm」、無ければ日付だけ', () => {
    vi.stubEnv('TZ', 'Asia/Tokyo');
    const withAt = buildReadyCards(
      baseInput({
        metadata: { ...METADATA, releaseDate: '2023-10-17', releasedAt: '2023-10-17T14:52:00.000Z' }
      })
    );
    expect(withAt.find((c) => c.key === 'releaseDate')?.value).toBe('2023/10/17 23:52');
    const dateOnly = buildReadyCards(
      baseInput({ metadata: { ...METADATA, releaseDate: '2023-10-17' } })
    );
    expect(dateOnly.find((c) => c.key === 'releaseDate')?.value).toBe('2023/10/17');
  });

  it('今の値も同じ書式で出す', () => {
    vi.stubEnv('TZ', 'Asia/Tokyo');
    const cards = buildReadyCards(
      baseInput({
        metadata: { ...METADATA, releaseDate: '2023-10-18' },
        current: { ...baseInput().current, releaseDate: '2023-10-17 23:52' }
      })
    );
    expect(String(cards.find((c) => c.key === 'releaseDate')?.value)).toContain('2023/10/17 23:52');
  });
});

// 購入ページの持ち主の行。種類が入れ替わるときは外す側を previous（取り消し線）にして警告の注記を添える
describe('buildReadyCards - 持ち主の行（パブリッシャー / 作者）', () => {
  const ONLY_PRIMARY: ExtractedMetadata = {
    source: 'collected',
    primaryCreator: 'Mika Aoyama',
    creators: [],
    tagNames: []
  };
  const run = (over: {
    metadata?: ExtractedMetadata;
    kind?: 'publisher' | 'author';
    name: string;
    checked: boolean;
  }) => {
    const metadata = over.metadata ?? ONLY_PRIMARY;
    const field = metadata.publisher ? 'publisher' : 'primaryCreator';
    const base = baseInput();
    const cards = buildReadyCards({
      ...base,
      metadata,
      selection: baseSelection({ publisher: false, primaryCreator: false, [field]: over.checked }),
      current: {
        ...base.current,
        primaryCreatorName: over.name,
        primaryOwnerKind: over.kind ?? 'publisher'
      },
      workFormatRow: null,
      maturityRatingRow: null
    });
    return cards.find((c) => c.key === 'publisher');
  };

  it('採録の代表者は作者の行になり、今がサークルなら外す側を previous にして注記を出す', () => {
    expect(run({ name: 'ねこみみ工房', kind: 'publisher', checked: true })).toMatchObject({
      label: '作者',
      value: 'Mika Aoyama',
      previous: 'パブリッシャー ねこみみ工房',
      note: 'パブリッシャーを外して作者にします',
      noteTone: 'warning'
    });
  });

  it('今が空なら注記も previous も出さない', () => {
    const card = run({ name: '', kind: 'publisher', checked: true });
    expect(card).toMatchObject({ label: '作者', value: 'Mika Aoyama' });
    expect(card).not.toHaveProperty('previous');
    expect(card).not.toHaveProperty('note');
  });

  it('同じ種類の置き換えで、チェックが外れていれば「入れ替えます（いまは…）」を出す', () => {
    expect(run({ name: '前の作者', kind: 'author', checked: false })).toMatchObject({
      label: '作者',
      value: 'Mika Aoyama',
      note: '取り込むと作者を入れ替えます（いまは作者 前の作者）',
      noteTone: 'warning'
    });
  });

  it('同じ種類の置き換えでチェックが入っていれば従来どおり「旧 → 新」で注記なし', () => {
    const card = run({ name: '前の作者', kind: 'author', checked: true });
    expect(card?.value).toBe('前の作者 → Mika Aoyama');
    expect(card).not.toHaveProperty('note');
  });

  it('publisher の行はサークル。今が作者なら作者を外してパブリッシャーにする', () => {
    const metadata: ExtractedMetadata = {
      source: 'collected',
      publisher: 'ねこみみ工房',
      creators: [],
      tagNames: []
    };
    expect(run({ metadata, name: 'Mika Aoyama', kind: 'author', checked: true })).toMatchObject({
      label: 'パブリッシャー',
      value: 'ねこみみ工房',
      previous: '作者 Mika Aoyama',
      note: '作者を外してパブリッシャーにします'
    });
  });

  it('ファイル由来の代表者は従来どおりサークルへ入る（作者へ切り替えない）', () => {
    const metadata: ExtractedMetadata = { ...ONLY_PRIMARY, source: 'audio' };
    const card = run({ metadata, name: '', kind: 'publisher', checked: true });
    expect(card).toMatchObject({ label: 'パブリッシャー', value: 'Mika Aoyama' });
  });
});
