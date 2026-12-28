import { describe, expect, it } from 'vitest';
import { buildInitialSelection, hasAnySelection } from './buildInitialSelection';
import type { ExtractedMetadata } from './types';

const METADATA: ExtractedMetadata = {
  source: 'comicinfo',
  title: '魔女の旅',
  creators: [{ name: '山田太郎', sourceRole: 'Writer' }],
  tagNames: ['ファンタジー', '冒険'],
  publisher: 'さんぷる社',
  seriesName: '魔女の旅',
  volNumber: 3,
  releaseDate: '2020-05-03'
};

const EMPTY_FORM = {
  title: '',
  primaryCreatorName: '',
  publisherName: '',
  seriesName: '',
  volNumber: '',
  releaseDate: ''
};

/** 音声から取れるのはアーティストとアルバム名くらい、というケース */
const AUDIO_METADATA: ExtractedMetadata = {
  source: 'audio',
  title: '魔女の旅',
  primaryCreator: 'サークルA',
  creators: [],
  tagNames: []
};

const OPTIONS = { autoTitle: '', knownTags: [] };

describe('buildInitialSelection', () => {
  it('空欄の項目は既定でチェックする', () => {
    const selection = buildInitialSelection(METADATA, EMPTY_FORM, OPTIONS);

    expect(selection).toMatchObject({
      title: true,
      publisher: true,
      seriesName: true,
      volNumber: true,
      releaseDate: true
    });
  });

  it('ユーザーが打ち直した値は上書きしないよう既定 OFF にする', () => {
    const selection = buildInitialSelection(
      METADATA,
      { ...EMPTY_FORM, title: '自分で決めたタイトル', publisherName: '別の出版社' },
      OPTIONS
    );

    expect(selection.title).toBe(false);
    expect(selection.publisher).toBe(false);
    expect(selection.seriesName).toBe(true);
  });

  // useAutoTitleFromFileName がファイル名で埋めた値はユーザーの入力ではないので上書きしてよい
  it('タイトルがファイル名由来の自動値なら既定 ON のままにする', () => {
    const selection = buildInitialSelection(
      METADATA,
      { ...EMPTY_FORM, title: '魔女の旅_03' },
      { ...OPTIONS, autoTitle: '魔女の旅_03' }
    );

    expect(selection.title).toBe(true);
  });

  it('代表者は必須欄が空欄なら既定でチェックする', () => {
    expect(buildInitialSelection(AUDIO_METADATA, EMPTY_FORM, OPTIONS).primaryCreator).toBe(true);
  });

  it('必須欄が入力済みなら代表者は既定 OFF にする', () => {
    const selection = buildInitialSelection(
      AUDIO_METADATA,
      { ...EMPTY_FORM, primaryCreatorName: '自分で入れたサークル' },
      OPTIONS
    );

    expect(selection.primaryCreator).toBe(false);
  });

  it('メタデータに値が無い項目はチェックしない', () => {
    const selection = buildInitialSelection(
      { source: 'audio', title: 'A', creators: [], tagNames: [] },
      EMPTY_FORM,
      OPTIONS
    );

    expect(selection).toMatchObject({
      title: true,
      primaryCreator: false,
      publisher: false,
      seriesName: false,
      volNumber: false,
      releaseDate: false
    });
  });

  it('作者は既定でチェックし、抽出時のロールを初期値にする', () => {
    const selection = buildInitialSelection(METADATA, EMPTY_FORM, OPTIONS);

    expect(selection.creators).toEqual([true]);
    expect(selection.creatorRoles).toEqual(['author']);
  });

  // CreatorType マスタは環境で入れ替わりうる。存在しない id を初期値にすると Select が空になる
  it('マスタに無いロールは作者へ丸める', () => {
    const metadata = {
      source: 'comicinfo' as const,
      creators: [
        { name: '鈴木花子', sourceRole: 'Penciller' },
        { name: '山田太郎', sourceRole: 'Writer' }
      ],
      tagNames: []
    };

    const selection = buildInitialSelection(metadata, EMPTY_FORM, {
      ...OPTIONS,
      creatorTypeIds: ['author', 'scenario']
    });

    expect(selection.creatorRoles).toEqual(['author', 'author']);
  });

  it('creatorTypeIds を渡さなければロールはそのまま使う', () => {
    const metadata = {
      source: 'comicinfo' as const,
      creators: [{ name: '鈴木花子', sourceRole: 'Penciller' }],
      tagNames: []
    };

    expect(buildInitialSelection(metadata, EMPTY_FORM, OPTIONS).creatorRoles).toEqual(['illust']);
  });

  // 役割は抽出時の推測ではなく、いま選ばれている作品形式から導出する
  it('作品形式を渡すと音声の演者ロールがそれに従う', () => {
    const metadata = {
      source: 'audio' as const,
      creators: [{ name: '花子', sourceRole: 'artist' }],
      tagNames: []
    };

    const voice = buildInitialSelection(metadata, EMPTY_FORM, {
      ...OPTIONS,
      contentTypeId: 'voice'
    });
    const audio = buildInitialSelection(metadata, EMPTY_FORM, {
      ...OPTIONS,
      contentTypeId: 'audio'
    });

    expect(voice.creatorRoles).toEqual(['voice']);
    expect(audio.creatorRoles).toEqual(['music']);
  });

  it('既存タグに一致した語だけを選択済みにし、その id を持たせる', () => {
    const selection = buildInitialSelection(METADATA, EMPTY_FORM, {
      autoTitle: '',
      knownTags: [
        { id: 10, name: 'ファンタジー', primaryParentTitle: '作品傾向' },
        { id: 11, name: '恋愛', primaryParentTitle: null }
      ]
    });

    expect(selection.tags).toEqual([
      { id: 10, name: 'ファンタジー', primaryParentTitle: '作品傾向' }
    ]);
  });
});

describe('buildInitialSelection - 購入ページの代表者 1 行化（showPublisher）', () => {
  // 購入ページでは primaryCreator と publisher が同じ「サークル / 作者」欄を取り合う。
  // 畳んだ行では常にどちらか一方だけが true という不変条件をここで固定する
  const CASES: {
    label: string;
    primaryCreator?: string;
    publisher?: string;
    currentPrimaryCreatorName?: string;
    expected: { primaryCreator: boolean; publisher: boolean };
  }[] = [
    {
      label: 'publisher しか無い',
      publisher: 'さんぷる社',
      expected: { primaryCreator: false, publisher: true }
    },
    {
      label: 'primaryCreator しか無い',
      primaryCreator: 'サークルA',
      expected: { primaryCreator: true, publisher: false }
    },
    {
      label: '両方あるが同値でも publisher 側を採る（入る値は同じ）',
      primaryCreator: 'サークルA',
      publisher: 'サークルA',
      expected: { primaryCreator: false, publisher: true }
    },
    {
      label: '両方あって異なる・現在値が空 → publisher 側だけ（採録ではこちらがサークル名）',
      primaryCreator: 'あかつきしおん',
      publisher: 'サークルA',
      expected: { primaryCreator: false, publisher: true }
    },
    {
      label: '両方あって異なる・現在値が埋まっている → 両方 OFF',
      primaryCreator: 'あかつきしおん',
      publisher: 'サークルA',
      currentPrimaryCreatorName: '既存のサークル',
      expected: { primaryCreator: false, publisher: false }
    }
  ];

  it.each(CASES)('$label', ({ primaryCreator, publisher, currentPrimaryCreatorName, expected }) => {
    const selection = buildInitialSelection(
      { source: 'collected', primaryCreator, publisher, creators: [], tagNames: [] },
      { ...EMPTY_FORM, primaryCreatorName: currentPrimaryCreatorName ?? '' },
      { ...OPTIONS, showPublisher: true }
    );

    expect(selection.primaryCreator).toBe(expected.primaryCreator);
    expect(selection.publisher).toBe(expected.publisher);
    // 不変条件: 畳んだ行では両方 true になることは無い
    expect(selection.primaryCreator && selection.publisher).toBe(false);
  });

  // showPublisher を渡さないページ（定期購読・SNS）は従来どおり独立に判定する
  it('showPublisher を渡さなければ従来どおり primaryCreator と publisher は独立に判定する', () => {
    const selection = buildInitialSelection(
      {
        source: 'audio',
        primaryCreator: 'サークルA',
        publisher: 'DLsite',
        creators: [],
        tagNames: []
      },
      EMPTY_FORM,
      OPTIONS
    );

    expect(selection.primaryCreator).toBe(true);
    expect(selection.publisher).toBe(true);
  });
});

describe('buildInitialSelection - 採録の作品形式・レーティング', () => {
  const CASES: {
    label: string;
    workFormat?: { name: string; contentTypeId: string | null };
    ageRating?: { name: string; maturityRatingId: string | null };
    current?: { contentTypeId?: string; maturityRatingId?: string };
    expected: { contentType: boolean; maturityRating: boolean };
  }[] = [
    {
      label: '対応表で引けて現在値が空なら ON',
      workFormat: { name: 'コミック', contentTypeId: 'manga' },
      ageRating: { name: 'R18', maturityRatingId: 'r18' },
      expected: { contentType: true, maturityRating: true }
    },
    {
      label: '現在値が埋まっていれば OFF',
      workFormat: { name: 'コミック', contentTypeId: 'manga' },
      ageRating: { name: 'R18', maturityRatingId: 'r18' },
      current: { contentTypeId: 'cg', maturityRatingId: 'general' },
      expected: { contentType: false, maturityRating: false }
    },
    {
      label: '対応表に無い（id が null）＝未割当なら現在値が空でも OFF',
      workFormat: { name: '謎の形式', contentTypeId: null },
      ageRating: { name: '謎のレーティング', maturityRatingId: null },
      expected: { contentType: false, maturityRating: false }
    },
    {
      label: 'レーンが無ければ OFF',
      expected: { contentType: false, maturityRating: false }
    }
  ];

  it.each(CASES)('$label', ({ workFormat, ageRating, current, expected }) => {
    const selection = buildInitialSelection(
      { source: 'collected', workFormat, ageRating, creators: [], tagNames: [] },
      { ...EMPTY_FORM, ...current },
      OPTIONS
    );

    expect(selection.contentType).toBe(expected.contentType);
    expect(selection.maturityRating).toBe(expected.maturityRating);
  });

  it('作品形式・レーティングだけでも hasAnySelection は true', () => {
    const selection = buildInitialSelection(
      {
        source: 'collected',
        workFormat: { name: 'コミック', contentTypeId: 'manga' },
        creators: [],
        tagNames: []
      },
      EMPTY_FORM,
      OPTIONS
    );
    expect(hasAnySelection(selection)).toBe(true);
  });
});

describe('hasAnySelection', () => {
  it('既定で1つも選ばれていなければ false（ダイアログを自動で開かない）', () => {
    const nothing = buildInitialSelection(
      { source: 'audio', creators: [], tagNames: [] },
      EMPTY_FORM,
      OPTIONS
    );

    expect(hasAnySelection(nothing)).toBe(false);
  });

  it('1つでも選ばれていれば true', () => {
    expect(hasAnySelection(buildInitialSelection(METADATA, EMPTY_FORM, OPTIONS))).toBe(true);
  });

  // アーティストしか読めない音声でもダイアログを出す価値がある
  it('代表者だけでも true', () => {
    const selection = buildInitialSelection(
      { source: 'audio', primaryCreator: 'サークルA', creators: [], tagNames: [] },
      EMPTY_FORM,
      OPTIONS
    );

    expect(hasAnySelection(selection)).toBe(true);
  });
});

describe('buildInitialSelection - 採録レーン', () => {
  const COLLECTED: ExtractedMetadata = {
    source: 'collected',
    title: '魔女の旅',
    creators: [
      { name: '山田太郎', sourceRole: '原作', roleId: 'author' },
      { name: '謎の人', sourceRole: '謎の表記', roleId: null }
    ],
    tagNames: ['ふぁんたじー', '冒険'],
    tagIds: [[10], []],
    url: 'https://example.test/item/1',
    listPrice: { price: 1200, currency: 'JPY' },
    thumbnailUrl: '/api/inbox/collected/1/thumbnail',
    description: '説明文',
    articleBody: '本文'
  };
  const MASTER = { ...OPTIONS, creatorTypeIds: ['author', 'illust'] };

  // 役割を人が選んでいない行を既定 ON にすると、確定を押しただけで未確認の役割が入る
  it('未割当（対応表に無い）の行は既定チェック外し、割当済みは ON', () => {
    const selection = buildInitialSelection(COLLECTED, EMPTY_FORM, MASTER);
    expect(selection.creatorRoles).toEqual(['author', '']);
    expect(selection.creators).toEqual([true, false]);
  });

  // 別名で採録された語はサーバが本体の id へ解決済み。名前が一致しなくても id で選ぶ
  it('tagIds があれば名前が一致しなくても id で既定選択する', () => {
    const selection = buildInitialSelection(COLLECTED, EMPTY_FORM, {
      ...MASTER,
      knownTags: [{ id: 10, name: 'ファンタジー', primaryParentTitle: '作品傾向' }]
    });
    expect(selection.tags).toEqual([
      { id: 10, name: 'ファンタジー', primaryParentTitle: '作品傾向' }
    ]);
  });

  it('別名が複数の id を指すなら全部選ぶ', () => {
    const selection = buildInitialSelection(
      { ...COLLECTED, tagNames: ['百合'], tagIds: [[10, 11]] },
      EMPTY_FORM,
      {
        ...MASTER,
        knownTags: [
          { id: 10, name: 'ファンタジー' },
          { id: 11, name: '恋愛' }
        ]
      }
    );
    expect(selection.tags.map((t) => t.id)).toEqual([10, 11]);
  });

  it('id が空（未登録）なら従来どおり名前一致にフォールバックする', () => {
    const selection = buildInitialSelection(COLLECTED, EMPTY_FORM, {
      ...MASTER,
      knownTags: [{ id: 20, name: '冒険' }]
    });
    expect(selection.tags).toEqual([{ id: 20, name: '冒険', primaryParentTitle: null }]);
  });

  it('URL・サムネ・説明文は空欄なら ON、定価は値があれば常に ON', () => {
    const selection = buildInitialSelection(COLLECTED, EMPTY_FORM, MASTER);
    expect(selection).toMatchObject({
      url: true,
      listPrice: true,
      thumbnail: true,
      description: true
    });
  });

  // 記事は (contentId, kind) に unique が無い。既にあるのに既定 ON だと再取り込みのたびに増える
  it('URL 入力済み / サムネあり / 説明文の記事ありなら既定 OFF', () => {
    const selection = buildInitialSelection(
      COLLECTED,
      {
        ...EMPTY_FORM,
        url: 'https://example.test/other',
        hasThumbnail: true,
        hasDescription: true
      },
      MASTER
    );
    expect(selection).toMatchObject({
      url: false,
      thumbnail: false,
      description: false,
      listPrice: true
    });
  });

  // 編集ページの補完（F5）。追加ページには「上書き」の概念が無いので current.hasListPrice は
  // undefined のまま（常に ON）だが、編集ページは既に定価があれば既定 OFF にする
  it('編集ページで既に定価があれば既定 OFF（追加ページは上書きの概念が無いので常に ON）', () => {
    const selection = buildInitialSelection(
      COLLECTED,
      { ...EMPTY_FORM, hasListPrice: true },
      MASTER
    );
    expect(selection.listPrice).toBe(false);
  });

  it('記事本文は本文があれば ON（追加ページ = hasCollectedArticle が null / 未指定）', () => {
    expect(buildInitialSelection(COLLECTED, EMPTY_FORM, MASTER).articleBody).toBe(true);
    expect(
      buildInitialSelection(COLLECTED, { ...EMPTY_FORM, hasCollectedArticle: null }, MASTER)
        .articleBody
    ).toBe(true);
  });

  it('同じ採録の記事が既にあれば記事本文は既定 OFF、本文が無ければ OFF', () => {
    expect(
      buildInitialSelection(COLLECTED, { ...EMPTY_FORM, hasCollectedArticle: true }, MASTER)
        .articleBody
    ).toBe(false);
    expect(
      buildInitialSelection({ ...COLLECTED, articleBody: undefined }, EMPTY_FORM, MASTER)
        .articleBody
    ).toBe(false);
  });

  it('プランの候補があれば plan は既定 ON、無ければ OFF（hasAnySelection にも効く）', () => {
    const withPlan = {
      ...COLLECTED,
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
    expect(buildInitialSelection(withPlan, EMPTY_FORM, MASTER).plan).toBe(true);
    expect(buildInitialSelection(COLLECTED, EMPTY_FORM, MASTER).plan).toBe(false);
    const onlyPlan = {
      source: 'collected' as const,
      creators: [],
      tagNames: [],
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
    expect(hasAnySelection(buildInitialSelection(onlyPlan, EMPTY_FORM, OPTIONS))).toBe(true);
  });

  describe('プランは確定後の作者が候補の作者のときだけ ON', () => {
    const PLAN = {
      creatorId: 21,
      name: 'スタンダード',
      fee: 500,
      currency: 'JPY',
      requiredFee: { amount: 300, currency: 'JPY' }
    };
    const META = { ...COLLECTED, primaryCreator: '山田', primaryCreatorId: 21, plan: PLAN };

    it('作者の行を取り込むなら、その作者が候補の作者のとき ON / 別人なら OFF', () => {
      expect(buildInitialSelection(META, EMPTY_FORM, MASTER).plan).toBe(true);
      expect(
        buildInitialSelection({ ...META, primaryCreatorId: 99 }, EMPTY_FORM, MASTER).plan
      ).toBe(false);
      expect(
        buildInitialSelection({ ...META, primaryCreatorId: undefined }, EMPTY_FORM, MASTER).plan
      ).toBe(false);
    });

    it('作者欄が埋まっていて作者の行を取り込まない場合は、フォームの作者で判定する', () => {
      const filled = (primaryCreatorId: number | null) => ({
        ...EMPTY_FORM,
        primaryCreatorName: '山田',
        primaryCreatorId
      });
      const selection = buildInitialSelection(META, filled(21), MASTER);
      expect(selection.primaryCreator).toBe(false);
      expect(selection.plan).toBe(true);
      expect(buildInitialSelection(META, filled(99), MASTER).plan).toBe(false);
      // 名前だけで id が確定していない作者は一致とみなさない
      expect(buildInitialSelection(META, filled(null), MASTER).plan).toBe(false);
    });
  });

  it('ファイル由来（レーン無し）は 4 つとも OFF', () => {
    const selection = buildInitialSelection(METADATA, EMPTY_FORM, OPTIONS);
    expect(selection).toMatchObject({
      url: false,
      listPrice: false,
      thumbnail: false,
      description: false
    });
  });

  it('URL だけでも hasAnySelection は true', () => {
    const selection = buildInitialSelection(
      { source: 'collected', creators: [], tagNames: [], url: 'https://example.test/item/1' },
      EMPTY_FORM,
      OPTIONS
    );
    expect(hasAnySelection(selection)).toBe(true);
  });
});

describe('buildInitialSelection - 日付と日時', () => {
  const WITH_TIME = {
    ...METADATA,
    releaseDate: '2020-05-03',
    releasedAt: '2020-05-03T14:52:00.000Z'
  };

  it('日付が入っていて時刻が無い作品に、同じ日の時刻が届いたら既定で選ぶ', () => {
    const current = { ...EMPTY_FORM, releaseDate: '2020-05-03', releasedAt: null };
    expect(buildInitialSelection(WITH_TIME, current, OPTIONS).releaseDate).toBe(true);
  });

  it('フォームの値が時刻付きでも日付の部分だけで比べる（時刻が既にあれば選ばない）', () => {
    const current = {
      ...EMPTY_FORM,
      releaseDate: '2020-05-03 23:52',
      releasedAt: '2020-05-03T14:52:00.000Z'
    };
    expect(buildInitialSelection(WITH_TIME, current, OPTIONS).releaseDate).toBe(false);
  });

  it('日付が違う作品には時刻だけでは選ばない', () => {
    const current = { ...EMPTY_FORM, releaseDate: '2020-05-04', releasedAt: null };
    expect(buildInitialSelection(WITH_TIME, current, OPTIONS).releaseDate).toBe(false);
  });

  it('日付だけが届いたなら、日付が入っている作品は選ばない', () => {
    const current = { ...EMPTY_FORM, releaseDate: '2020-05-03', releasedAt: null };
    expect(buildInitialSelection(METADATA, current, OPTIONS).releaseDate).toBe(false);
  });
});
