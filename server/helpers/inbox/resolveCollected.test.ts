// @vitest-environment node
/**
 * 採録 payload をマスタへ突き合わせるヘルパの真理値表。
 *
 * `GET /inbox/collected/:id/resolved` が返す「候補」の規則をここで固定する。候補提示専用で
 * **何も書かない**（マスタも採録も）ことが最重要 — 書くのは常に人がダイアログで確定した後。
 *
 * tag / tagAlias / creator / publisher / series / platform / creatorRoleAlias / siteTermAlias を
 * deleteMany する加害側なので専用 numbered DB を使う。
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { createTestDb } from '../../test/createTestApp';
import type { CollectedPayload } from './collectedSchema';
import { resolveCollectedPayload } from './resolveCollected';

const db = createTestDb('test136.db');

let platformA = 0;
let platformB = 0;

/** 型付きの payload。schema を通さないのは NFD をそのまま渡す検証があるため（保存時は NFC 化される） */
function payload(over: Partial<CollectedPayload> = {}): CollectedPayload {
  return { title: '採録した作品', creators: [], tagNames: [], ...over };
}

const alias = (platformId: number, sourceRole: string, creatorTypeId: string) =>
  db.creatorRoleAlias.create({ data: { platformId, sourceRole, creatorTypeId } });

const termAlias = (platformId: number, kind: string, sourceTerm: string, targetId: string) =>
  db.siteTermAlias.create({ data: { platformId, kind, sourceTerm, targetId } });

const createTag = (title: string) => db.tag.create({ data: { title }, select: { id: true } });

/** 実行前後でマスタが増えていないことを見るための件数 */
async function masterCounts() {
  const [tag, tagAlias, creator, publisher, series, roleAlias, termAliasCount] = await Promise.all([
    db.tag.count(),
    db.tagAlias.count(),
    db.creator.count(),
    db.publisher.count(),
    db.series.count(),
    db.creatorRoleAlias.count(),
    db.siteTermAlias.count()
  ]);
  return { tag, tagAlias, creator, publisher, series, roleAlias, termAliasCount };
}

beforeEach(async () => {
  await db.collectedPayeeCreator.deleteMany();
  await db.collectedSitePublisher.deleteMany();
  await db.creatorRoleAlias.deleteMany();
  await db.siteTermAlias.deleteMany();
  await db.tagAlias.deleteMany();
  await db.tag.deleteMany();
  await db.creator.deleteMany();
  await db.publisher.deleteMany();
  await db.series.deleteMany();
  await db.platform.deleteMany();
  const [a, b] = await Promise.all([
    db.platform.create({ data: { name: '解決テストA' } }),
    db.platform.create({ data: { name: '解決テストB' } })
  ]);
  platformA = a.id;
  platformB = b.id;
  // db push 直後の DB はマスタが空なので、対応表の FK が要る役割 / 作品形式 / レーティングは upsert で用意する
  await Promise.all([
    db.creatorType.upsert({
      where: { id: 'author' },
      update: {},
      create: { id: 'author', name: '作者' }
    }),
    db.creatorType.upsert({
      where: { id: 'illust' },
      update: {},
      create: { id: 'illust', name: 'イラスト' }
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
    })
  ]);
});

afterAll(async () => {
  await db.$disconnect();
});

describe('resolveCollectedPayload — creators（役割）', () => {
  it('対応表にある表記は roleId、無い表記は null を payload.creators と同順で返す', async () => {
    await alias(platformA, '原作', 'author');
    await alias(platformA, 'イラスト', 'illust');

    const res = await resolveCollectedPayload(
      db,
      platformA,
      payload({
        creators: [
          { name: '山田', sourceRole: 'イラスト' },
          { name: '佐藤', sourceRole: '未知の見出し' },
          { name: '鈴木', sourceRole: '原作' }
        ]
      })
    );

    expect(res.creators.map((c) => c.roleId)).toEqual(['illust', null, 'author']);
    expect(res.creators.map((c) => c.name)).toEqual(['山田', '佐藤', '鈴木']);
    expect(res.creators.map((c) => c.sourceRole)).toEqual(['イラスト', '未知の見出し', '原作']);
  });

  it('別プラットフォームの同じ表記は引かない（鍵に platform を含める判断の固定）', async () => {
    await alias(platformB, '原作', 'author');

    const res = await resolveCollectedPayload(
      db,
      platformA,
      payload({ creators: [{ name: '山田', sourceRole: '原作' }] })
    );

    expect(res.creators[0].roleId).toBeNull();
  });
});

describe('resolveCollectedPayload — creators（人物）', () => {
  it('同名のクリエイターがちょうど1件なら creatorId、0件なら null', async () => {
    const one = await db.creator.create({ data: { name: '山田' }, select: { id: true } });

    const res = await resolveCollectedPayload(
      db,
      platformA,
      payload({
        creators: [
          { name: '山田', sourceRole: '原作' },
          { name: '誰も知らない', sourceRole: '原作' }
        ]
      })
    );

    expect(res.creators.map((c) => c.creatorId)).toEqual([one.id, null]);
  });

  it('同名別人（distinguishingText 違い）が2件あれば null（人物を推測しない）', async () => {
    // 先頭を採ると別人に紐付く。null は「id 無しで名前だけ渡す」＝既存の { id, name } 規約
    await db.creator.create({ data: { name: '山田', distinguishingText: '漫画家' } });
    await db.creator.create({ data: { name: '山田', distinguishingText: '声優' } });

    const res = await resolveCollectedPayload(
      db,
      platformA,
      payload({ creators: [{ name: '山田', sourceRole: '原作' }] })
    );

    expect(res.creators[0].creatorId).toBeNull();
  });

  it('primaryCreator も同じ規則で、payload に無ければ null', async () => {
    const circle = await db.creator.create({ data: { name: 'サークルA' }, select: { id: true } });

    const found = await resolveCollectedPayload(
      db,
      platformA,
      payload({ primaryCreator: 'サークルA' })
    );
    const unknown = await resolveCollectedPayload(
      db,
      platformA,
      payload({ primaryCreator: '無名' })
    );
    const absent = await resolveCollectedPayload(db, platformA, payload());

    expect(found.primaryCreator).toEqual({ name: 'サークルA', creatorId: circle.id });
    expect(unknown.primaryCreator).toEqual({ name: '無名', creatorId: null });
    expect(absent.primaryCreator).toBeNull();
  });
});

describe('resolveCollectedPayload — 末尾に告知の付いた名前', () => {
  const primary = async (name: string) =>
    (await resolveCollectedPayload(db, platformA, payload({ primaryCreator: name })))
      .primaryCreator;

  it('告知を除いて同じ人が 1 人なら、その人に決める（告知はどちらに付いていてもよい）', async () => {
    const name = 'みずたま@C104 日曜西B-02b';
    const { id } = await db.creator.create({ data: { name } });
    for (const incoming of ['みずたま@C105 土曜東A-01a', 'みずたま']) {
      expect(await primary(incoming)).toEqual({ name: incoming, creatorId: id, creatorName: name });
    }
  });

  it('同じ名前の人がいれば、告知違いの人より先に当てる', async () => {
    await db.creator.create({ data: { name: 'みずたま' } });
    const { id } = await db.creator.create({ data: { name: 'みずたま@C105' } });
    expect(await primary('みずたま@C105')).toEqual({ name: 'みずたま@C105', creatorId: id });
  });

  it('まだいなければ、告知を除いた名前で作れるように渡す（クレジットも同じ）', async () => {
    const name = 'みずたま＠お仕事募集中';
    const res = await resolveCollectedPayload(
      db,
      platformA,
      payload({ primaryCreator: name, creators: [{ name, sourceRole: '作画' }] })
    );
    expect(res.primaryCreator).toEqual({ name, creatorId: null, creatorName: 'みずたま' });
    expect(res.creators[0]).toMatchObject({ name, creatorId: null, creatorName: 'みずたま' });
  });

  it('告知と言い切れない「@…」の違いや、2 人以上いるときは決めない', async () => {
    await db.creator.create({ data: { name: 'みずたま@水玉工房' } });
    expect((await primary('みずたま'))?.creatorId).toBeNull();
    await db.creator.create({ data: { name: 'みずたま', distinguishingText: 'A' } });
    await db.creator.create({ data: { name: 'みずたま', distinguishingText: 'B' } });
    expect((await primary('みずたま@C105'))?.creatorId).toBeNull();
  });
});

describe('resolveCollectedPayload — primaryCreatorExternalId（対応表で作者を引く）', () => {
  const remember = (platformId: number, payeeExternalId: string, creatorId: number) =>
    db.collectedPayeeCreator.create({ data: { platformId, payeeExternalId, creatorId } });

  it('対応表で引けたらその creatorId。マスタの名前を creatorName に、matchedBy=externalId を持つ', async () => {
    const creator = await db.creator.create({ data: { name: '新しい名前' }, select: { id: true } });
    await remember(platformA, 'site-1', creator.id);

    const res = await resolveCollectedPayload(
      db,
      platformA,
      payload({ primaryCreator: '改名前の名前', primaryCreatorExternalId: 'site-1' })
    );

    expect(res.primaryCreator).toEqual({
      name: '改名前の名前',
      creatorId: creator.id,
      matchedBy: 'externalId',
      creatorName: '新しい名前'
    });
  });

  it('名前で別のクリエイターが引けても ID が勝つ', async () => {
    const byId = await db.creator.create({ data: { name: '本人' }, select: { id: true } });
    const byName = await db.creator.create({ data: { name: '同名の別人' }, select: { id: true } });
    await remember(platformA, 'site-1', byId.id);

    const res = await resolveCollectedPayload(
      db,
      platformA,
      payload({ primaryCreator: '同名の別人', primaryCreatorExternalId: 'site-1' })
    );

    expect(res.primaryCreator?.creatorId).toBe(byId.id);
    expect(res.primaryCreator?.creatorId).not.toBe(byName.id);
  });

  it('対応が無ければ今までどおり名前で引く（matchedBy は持たない）', async () => {
    const creator = await db.creator.create({ data: { name: 'サークルA' }, select: { id: true } });

    const res = await resolveCollectedPayload(
      db,
      platformA,
      payload({ primaryCreator: 'サークルA', primaryCreatorExternalId: 'unknown' })
    );

    expect(res.primaryCreator).toEqual({ name: 'サークルA', creatorId: creator.id });
  });

  it('名前が無く ID だけでも、対応があれば primaryCreator を作る（name は対応先の名前）', async () => {
    const creator = await db.creator.create({ data: { name: '対応先' }, select: { id: true } });
    await remember(platformA, 'site-1', creator.id);

    const res = await resolveCollectedPayload(
      db,
      platformA,
      payload({ primaryCreatorExternalId: 'site-1' })
    );

    expect(res.primaryCreator).toEqual({
      name: '対応先',
      creatorId: creator.id,
      matchedBy: 'externalId',
      creatorName: '対応先'
    });
  });

  it('ID だけで対応も無ければ null', async () => {
    const res = await resolveCollectedPayload(
      db,
      platformA,
      payload({ primaryCreatorExternalId: 'none' })
    );

    expect(res.primaryCreator).toBeNull();
  });

  it('ID が無ければ完全に従来どおり（対応表があっても使わない）', async () => {
    const creator = await db.creator.create({ data: { name: '誰か' }, select: { id: true } });
    await remember(platformA, 'site-1', creator.id);

    const res = await resolveCollectedPayload(db, platformA, payload({ primaryCreator: '無名' }));

    expect(res.primaryCreator).toEqual({ name: '無名', creatorId: null });
  });

  it('別プラットフォームの対応は使わない', async () => {
    const creator = await db.creator.create({ data: { name: '誰か' }, select: { id: true } });
    await remember(platformB, 'site-1', creator.id);

    const res = await resolveCollectedPayload(
      db,
      platformA,
      payload({ primaryCreator: '無名', primaryCreatorExternalId: 'site-1' })
    );

    expect(res.primaryCreator).toEqual({ name: '無名', creatorId: null });
  });
});

describe('resolveCollectedPayload — tags', () => {
  it('別名が複数 tagId を持つ名前は全部、本体のみは1件、未登録は [] を tagNames と同順で返す', async () => {
    const person = await createTag('佐藤太郎');
    const uniform = await createTag('制服');
    const action = await createTag('アクション');
    // 分割された別名: 「佐藤太郎(制服)」→ 佐藤太郎 + 制服
    await db.tagAlias.createMany({
      data: [
        { name: '佐藤太郎(制服)', tagId: person.id },
        { name: '佐藤太郎(制服)', tagId: uniform.id }
      ]
    });

    const res = await resolveCollectedPayload(
      db,
      platformA,
      payload({ tagNames: ['佐藤太郎(制服)', 'アクション', '未登録タグ'] })
    );

    expect(res.tags).toEqual([
      {
        name: '佐藤太郎(制服)',
        tagIds: [person.id, uniform.id],
        tagTitles: ['佐藤太郎', '制服']
      },
      { name: 'アクション', tagIds: [action.id], tagTitles: ['アクション'] },
      { name: '未登録タグ', tagIds: [], tagTitles: [] }
    ]);
  });

  it('別名で届いた表記には、本来の名前を tagTitles で添える（name は届いた表記のまま）', async () => {
    const fantasy = await createTag('ファンタジー');
    await db.tagAlias.create({ data: { name: '幻想', tagId: fantasy.id } });

    const res = await resolveCollectedPayload(db, platformA, payload({ tagNames: ['幻想'] }));

    expect(res.tags).toEqual([{ name: '幻想', tagIds: [fantasy.id], tagTitles: ['ファンタジー'] }]);
  });

  it('同じ文字列が別名にもタグ本体にもある場合は別名が勝つ（resolveTagIds と同じ優先順）', async () => {
    // 不変条件上は起きないはずの状態だが、順序が逆だと分割で消した旧名が本体として復活する
    const stale = await createTag('旧名');
    const current = await createTag('新名');
    await db.tagAlias.create({ data: { name: '旧名', tagId: current.id } });

    const res = await resolveCollectedPayload(db, platformA, payload({ tagNames: ['旧名'] }));

    expect(res.tags[0].tagIds).toEqual([current.id]);
    expect(res.tags[0].tagIds).not.toContain(stale.id);
  });
});

describe('resolveCollectedPayload — publisher / series', () => {
  it('NFC の名前完全一致のみ（前後の空白や大小の違いは当てない）', async () => {
    const pub = await db.publisher.create({ data: { name: 'Sample Pub' }, select: { id: true } });
    const ser = await db.series.create({ data: { title: 'Dragon' }, select: { id: true } });

    const exact = await resolveCollectedPayload(
      db,
      platformA,
      payload({ publisher: 'Sample Pub', seriesName: 'Dragon' })
    );
    const loose = await resolveCollectedPayload(
      db,
      platformA,
      payload({ publisher: 'sample pub', seriesName: ' Dragon ' })
    );
    const absent = await resolveCollectedPayload(db, platformA, payload());

    expect(exact.publisher).toEqual({ name: 'Sample Pub', id: pub.id });
    expect(exact.series).toEqual({ name: 'Dragon', id: ser.id });
    expect(loose.publisher).toEqual({ name: 'sample pub', id: null });
    expect(loose.series).toEqual({ name: ' Dragon ', id: null });
    expect(absent.publisher).toBeNull();
    expect(absent.series).toBeNull();
  });
});

describe('resolveCollectedPayload — publisherExternalId（対応表でパブリッシャーを引く）', () => {
  const remember = (platformId: number, publisherExternalId: string, publisherId: number) =>
    db.collectedSitePublisher.create({ data: { platformId, publisherExternalId, publisherId } });

  it('対応表で引けたらその id。マスタの名前を publisherName に、matchedBy=externalId を持つ', async () => {
    const pub = await db.publisher.create({ data: { name: '新しい名前' }, select: { id: true } });
    await remember(platformA, 'RG001', pub.id);

    const res = await resolveCollectedPayload(
      db,
      platformA,
      payload({ publisher: '改名前の名前', publisherExternalId: 'RG001' })
    );

    expect(res.publisher).toEqual({
      name: '改名前の名前',
      id: pub.id,
      matchedBy: 'externalId',
      publisherName: '新しい名前'
    });
  });

  it('名前で別のパブリッシャーが引けても ID が勝つ', async () => {
    const byId = await db.publisher.create({ data: { name: '本人' }, select: { id: true } });
    const byName = await db.publisher.create({
      data: { name: '同名の別団体' },
      select: { id: true }
    });
    await remember(platformA, 'RG001', byId.id);

    const res = await resolveCollectedPayload(
      db,
      platformA,
      payload({ publisher: '同名の別団体', publisherExternalId: 'RG001' })
    );

    expect(res.publisher?.id).toBe(byId.id);
    expect(res.publisher?.id).not.toBe(byName.id);
  });

  it('名前が無く ID だけでも、対応があればマスタ名で返す', async () => {
    const pub = await db.publisher.create({ data: { name: 'マスタ名' }, select: { id: true } });
    await remember(platformA, 'RG001', pub.id);

    const res = await resolveCollectedPayload(
      db,
      platformA,
      payload({ publisherExternalId: 'RG001' })
    );

    expect(res.publisher).toEqual({
      name: 'マスタ名',
      id: pub.id,
      matchedBy: 'externalId',
      publisherName: 'マスタ名'
    });
  });

  it('対応が無ければ従来どおり名前で引く（matchedBy は持たない）', async () => {
    const pub = await db.publisher.create({ data: { name: 'Sample Pub' }, select: { id: true } });

    const res = await resolveCollectedPayload(
      db,
      platformA,
      payload({ publisher: 'Sample Pub', publisherExternalId: 'RG-unknown' })
    );

    expect(res.publisher).toEqual({ name: 'Sample Pub', id: pub.id });
  });

  it('対応が無く名前も無ければ null', async () => {
    const res = await resolveCollectedPayload(
      db,
      platformA,
      payload({ publisherExternalId: 'RG-unknown' })
    );
    expect(res.publisher).toBeNull();
  });

  it('別プラットフォームの同じ ID は使わない', async () => {
    const pub = await db.publisher.create({
      data: { name: '他サイトの団体' },
      select: { id: true }
    });
    await remember(platformB, 'RG001', pub.id);

    const res = await resolveCollectedPayload(
      db,
      platformA,
      payload({ publisher: '採録の表記', publisherExternalId: 'RG001' })
    );

    expect(res.publisher).toEqual({ name: '採録の表記', id: null });
  });

  it('何も書かない（マスタが増えない）', async () => {
    const pub = await db.publisher.create({ data: { name: 'マスタ名' }, select: { id: true } });
    await remember(platformA, 'RG001', pub.id);
    const before = await masterCounts();
    await resolveCollectedPayload(db, platformA, payload({ publisherExternalId: 'RG001' }));
    expect(await masterCounts()).toEqual(before);
  });
});

describe('resolveCollectedPayload — 正規化と不変', () => {
  it('NFD 入力でも NFC 保存のマスタ（役割・人物・タグ・出版社・シリーズ）に当たる', async () => {
    const nfc = 'バラード'.normalize('NFC');
    const nfd = nfc.normalize('NFD');
    expect(nfd).not.toBe(nfc);
    await alias(platformA, nfc, 'illust');
    const [creator, tag, publisher, series] = await Promise.all([
      db.creator.create({ data: { name: nfc }, select: { id: true } }),
      createTag(nfc),
      db.publisher.create({ data: { name: nfc }, select: { id: true } }),
      db.series.create({ data: { title: nfc }, select: { id: true } })
    ]);

    const res = await resolveCollectedPayload(
      db,
      platformA,
      payload({
        creators: [{ name: nfd, sourceRole: nfd }],
        primaryCreator: nfd,
        tagNames: [nfd],
        publisher: nfd,
        seriesName: nfd
      })
    );

    expect(res.creators[0]).toMatchObject({ roleId: 'illust', creatorId: creator.id });
    expect(res.primaryCreator?.creatorId).toBe(creator.id);
    expect(res.tags[0].tagIds).toEqual([tag.id]);
    expect(res.publisher?.id).toBe(publisher.id);
    expect(res.series?.id).toBe(series.id);
  });

  it('何も作らない: 未登録だらけの payload でもマスタの件数が変わらない', async () => {
    await alias(platformA, '原作', 'author');
    const before = await masterCounts();

    const res = await resolveCollectedPayload(
      db,
      platformA,
      payload({
        creators: [{ name: '新しい人', sourceRole: '新しい見出し' }],
        primaryCreator: '新しいサークル',
        tagNames: ['新しいタグ'],
        publisher: '新しい出版社',
        seriesName: '新しいシリーズ',
        workFormat: '新しい形式',
        ageRating: '新しいレーティング'
      })
    );

    expect(res.creators[0]).toEqual({
      name: '新しい人',
      sourceRole: '新しい見出し',
      roleId: null,
      creatorId: null
    });
    expect(res.workFormat).toEqual({ name: '新しい形式', contentTypeId: null });
    expect(res.ageRating).toEqual({ name: '新しいレーティング', maturityRatingId: null });
    expect(await masterCounts()).toEqual(before);
  });

  it('空の payload（creators / tagNames が空、他は未指定）では空配列と null を返す', async () => {
    const res = await resolveCollectedPayload(db, platformA, payload());

    expect(res).toEqual({
      creators: [],
      primaryCreator: null,
      tags: [],
      publisher: null,
      series: null,
      workFormat: null,
      ageRating: null
    });
  });
});

describe('resolveCollectedPayload — workFormat / ageRating', () => {
  it('対応表にある表記は id、無い表記は null（未割当）', async () => {
    await termAlias(platformA, 'workFormat', '漫画', 'manga');

    const found = await resolveCollectedPayload(db, platformA, payload({ workFormat: '漫画' }));
    const unknown = await resolveCollectedPayload(
      db,
      platformA,
      payload({ ageRating: '未知のレーティング' })
    );

    expect(found.workFormat).toEqual({ name: '漫画', contentTypeId: 'manga' });
    expect(unknown.ageRating).toEqual({ name: '未知のレーティング', maturityRatingId: null });
  });

  it('payload に項目が無ければ null を返す', async () => {
    const res = await resolveCollectedPayload(db, platformA, payload());

    expect(res.workFormat).toBeNull();
    expect(res.ageRating).toBeNull();
  });

  it('kind が違えば引かない（同じ表記が ageRating 側にあっても workFormat では引かない）', async () => {
    await termAlias(platformA, 'ageRating', '全年齢', 'all');

    const res = await resolveCollectedPayload(db, platformA, payload({ workFormat: '全年齢' }));

    expect(res.workFormat).toEqual({ name: '全年齢', contentTypeId: null });
  });

  it('別プラットフォームの同じ表記は引かない', async () => {
    await termAlias(platformB, 'workFormat', '漫画', 'manga');

    const res = await resolveCollectedPayload(db, platformA, payload({ workFormat: '漫画' }));

    expect(res.workFormat).toEqual({ name: '漫画', contentTypeId: null });
  });

  it('NFD 入力が NFC 保存行に当たる', async () => {
    const nfc = 'ボイス・ASMR'.normalize('NFC');
    const nfd = nfc.normalize('NFD');
    expect(nfd).not.toBe(nfc);
    await db.contentType.upsert({
      where: { id: 'voice' },
      update: {},
      create: { id: 'voice', name: '音声作品' }
    });
    await termAlias(platformA, 'workFormat', nfc, 'voice');

    const res = await resolveCollectedPayload(db, platformA, payload({ workFormat: nfd }));

    expect(res.workFormat).toEqual({ name: nfd, contentTypeId: 'voice' });
  });

  it('何も作らない: 実行前後でマスタ・対応表の行数が変わらない', async () => {
    await termAlias(platformA, 'ageRating', '全年齢', 'all');
    const before = await masterCounts();

    await resolveCollectedPayload(
      db,
      platformA,
      payload({ workFormat: '未登録の形式', ageRating: '全年齢' })
    );

    expect(await masterCounts()).toEqual(before);
  });
});
