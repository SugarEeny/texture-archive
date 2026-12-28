// @vitest-environment node
import { describe, it, expect, vi } from 'vitest';
import {
  lookupCreatorIds,
  lookupPublisherId,
  lookupSeriesId,
  resolveCreator,
  resolvePublisher,
  resolveSeries
} from './entityResolver';

const mockPublisher = (
  findUnique: ReturnType<typeof vi.fn>,
  create: ReturnType<typeof vi.fn>,
  aliasFindUnique: ReturnType<typeof vi.fn> = vi.fn().mockResolvedValue(null)
) => ({
  publisher: { findUnique, create },
  publisherAlias: { findUnique: aliasFindUnique }
});

const mockSeries = (
  findUnique: ReturnType<typeof vi.fn>,
  create: ReturnType<typeof vi.fn>,
  aliasFindUnique: ReturnType<typeof vi.fn> = vi.fn().mockResolvedValue(null)
) => ({
  series: { findUnique, create },
  seriesAlias: { findUnique: aliasFindUnique }
});

/** 本名一致 (creator.findMany) と別名一致 (creatorAlias.findMany) をまとめて差し替える */
const mockCreatorDb = (
  rows: { id: number }[] = [],
  aliasRows: { creatorId: number }[] = [],
  create: ReturnType<typeof vi.fn> = vi.fn()
) => ({
  creator: { findMany: vi.fn().mockResolvedValue(rows), create },
  creatorAlias: { findMany: vi.fn().mockResolvedValue(aliasRows) }
});

describe('resolvePublisher', () => {
  it('null を渡すと null を返す', async () => {
    const db = mockPublisher(vi.fn(), vi.fn());
    expect(await resolvePublisher(null, db as never)).toBeNull();
  });

  it('id のみの場合はその id を返す', async () => {
    const db = mockPublisher(vi.fn(), vi.fn());
    expect(await resolvePublisher({ id: 5 }, db as never)).toBe(5);
  });

  it('name で既存レコードが見つかった場合はその id を返す', async () => {
    const findUnique = vi.fn().mockResolvedValue({ id: 3 });
    const db = mockPublisher(findUnique, vi.fn());
    expect(await resolvePublisher({ name: 'サンプル出版A' }, db as never)).toBe(3);
    expect(findUnique).toHaveBeenCalledWith({ where: { name: 'サンプル出版A' } });
  });

  it('name で既存レコードが無い場合は新規作成して id を返す', async () => {
    const findUnique = vi.fn().mockResolvedValue(null);
    const create = vi.fn().mockResolvedValue({ id: 10 });
    const db = mockPublisher(findUnique, create);
    expect(await resolvePublisher({ name: 'NewPub' }, db as never)).toBe(10);
    expect(create).toHaveBeenCalledWith({ data: { name: 'NewPub' } });
  });

  it('id も name も無い場合は null を返す', async () => {
    const db = mockPublisher(vi.fn(), vi.fn());
    expect(await resolvePublisher({}, db as never)).toBeNull();
  });

  it('NFD の name は NFC に正規化して検索・作成する', async () => {
    // macOS ファイル名由来の NFD（ハ + U+3099）でも NFC で既存判定・保存される
    const findUnique = vi.fn().mockResolvedValue(null);
    const create = vi.fn().mockResolvedValue({ id: 30 });
    const db = mockPublisher(findUnique, create);
    expect(await resolvePublisher({ name: 'バンダイ' }, db as never)).toBe(30);
    expect(findUnique).toHaveBeenCalledWith({ where: { name: 'バンダイ' } });
    expect(create).toHaveBeenCalledWith({ data: { name: 'バンダイ' } });
  });

  it('本名に無くても別名に当たれば別名先の id を返し、新規作成しない', async () => {
    const findUnique = vi.fn().mockResolvedValue(null);
    const create = vi.fn();
    const aliasFindUnique = vi.fn().mockResolvedValue({ name: '旧サンプル出版', publisherId: 42 });
    const db = mockPublisher(findUnique, create, aliasFindUnique);
    expect(await resolvePublisher({ name: '旧サンプル出版' }, db as never)).toBe(42);
    expect(aliasFindUnique).toHaveBeenCalledWith({ where: { name: '旧サンプル出版' } });
    expect(create).not.toHaveBeenCalled();
  });
});

describe('resolveSeries', () => {
  it('null を渡すと null を返す', async () => {
    const db = mockSeries(vi.fn(), vi.fn());
    expect(await resolveSeries(null, db as never)).toBeNull();
  });

  it('id のみの場合はその id を返す', async () => {
    const db = mockSeries(vi.fn(), vi.fn());
    expect(await resolveSeries({ id: 7 }, db as never)).toBe(7);
  });

  it('name で既存シリーズが見つかった場合はその id を返す', async () => {
    const findUnique = vi.fn().mockResolvedValue({ id: 2 });
    const db = mockSeries(findUnique, vi.fn());
    expect(await resolveSeries({ name: 'Dragon Ball' }, db as never)).toBe(2);
    expect(findUnique).toHaveBeenCalledWith({ where: { title: 'Dragon Ball' } });
  });

  it('name で既存シリーズが無い場合は新規作成して id を返す', async () => {
    const findUnique = vi.fn().mockResolvedValue(null);
    const create = vi.fn().mockResolvedValue({ id: 20 });
    const db = mockSeries(findUnique, create);
    expect(await resolveSeries({ name: 'NewSeries' }, db as never)).toBe(20);
    expect(create).toHaveBeenCalledWith({ data: { title: 'NewSeries' } });
  });

  it('本名に無くても別名に当たれば別名先の id を返し、新規作成しない', async () => {
    const findUnique = vi.fn().mockResolvedValue(null);
    const create = vi.fn();
    const aliasFindUnique = vi.fn().mockResolvedValue({ name: '旧シリーズ名', seriesId: 55 });
    const db = mockSeries(findUnique, create, aliasFindUnique);
    expect(await resolveSeries({ name: '旧シリーズ名' }, db as never)).toBe(55);
    expect(aliasFindUnique).toHaveBeenCalledWith({ where: { name: '旧シリーズ名' } });
    expect(create).not.toHaveBeenCalled();
  });
});

describe('resolveCreator', () => {
  it('id のみの場合はその id を返す', async () => {
    const db = mockCreatorDb();
    expect(await resolveCreator({ id: 9 }, db as never)).toBe(9);
  });

  it('本名で既存クリエイターが見つかった場合はその id を返す', async () => {
    const db = mockCreatorDb([{ id: 4 }]);
    expect(await resolveCreator({ name: 'Toriyama' }, db as never)).toBe(4);
    expect(db.creator.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { name: 'Toriyama' } })
    );
  });

  it('本名一致が複数あれば id 昇順の先頭を返す（従来どおり順序を固定）', async () => {
    const db = mockCreatorDb([{ id: 4 }, { id: 9 }]);
    expect(await resolveCreator({ name: 'Toriyama' }, db as never)).toBe(4);
  });

  it('本名に無くても別名に当たればその id を返し、新規作成しない', async () => {
    const create = vi.fn();
    const db = mockCreatorDb([], [{ creatorId: 7 }], create);
    expect(await resolveCreator({ name: 'ペンネーム' }, db as never)).toBe(7);
    expect(create).not.toHaveBeenCalled();
  });

  it('本名にも別名にも無い場合は新規作成して id を返す', async () => {
    const create = vi.fn().mockResolvedValue({ id: 15 });
    const db = mockCreatorDb([], [], create);
    expect(await resolveCreator({ name: 'New Author' }, db as never)).toBe(15);
    expect(create).toHaveBeenCalledWith({ data: { name: 'New Author' } });
  });

  it('id も name も無い場合は null を返す', async () => {
    const db = mockCreatorDb();
    expect(await resolveCreator({}, db as never)).toBeNull();
  });
});

/**
 * 作らずに引くだけの口。採録の解決（候補提示だけで書かない）が使う。
 * resolve* と同じ「本名 → 別名」の順で、見つからなくてもマスタを増やさない。
 */
describe('lookupPublisherId / lookupSeriesId', () => {
  it('見つかれば id、無ければ null で create を呼ばない（publisher）', async () => {
    const found = mockPublisher(vi.fn().mockResolvedValue({ id: 3 }), vi.fn());
    expect(await lookupPublisherId('サンプル出版A', found as never)).toBe(3);
    // 本名に当たったので別名表は引かない
    expect(found.publisherAlias.findUnique).not.toHaveBeenCalled();

    const missing = mockPublisher(vi.fn().mockResolvedValue(null), vi.fn());
    expect(await lookupPublisherId('未登録', missing as never)).toBeNull();
    expect(missing.publisher.create).not.toHaveBeenCalled();
  });

  it('見つかれば id、無ければ null で create を呼ばない（series）', async () => {
    const found = mockSeries(vi.fn().mockResolvedValue({ id: 2 }), vi.fn());
    expect(await lookupSeriesId('Dragon Ball', found as never)).toBe(2);
    expect(found.series.findUnique).toHaveBeenCalledWith({ where: { title: 'Dragon Ball' } });
    expect(found.seriesAlias.findUnique).not.toHaveBeenCalled();

    const missing = mockSeries(vi.fn().mockResolvedValue(null), vi.fn());
    expect(await lookupSeriesId('未登録', missing as never)).toBeNull();
    expect(missing.series.create).not.toHaveBeenCalled();
  });

  it('本名に当たらなければ別名表を引く（publisher）', async () => {
    const aliasFindUnique = vi.fn().mockResolvedValue({ name: '旧名', publisherId: 8 });
    const db = mockPublisher(vi.fn().mockResolvedValue(null), vi.fn(), aliasFindUnique);
    expect(await lookupPublisherId('旧名', db as never)).toBe(8);
    expect(aliasFindUnique).toHaveBeenCalledWith({ where: { name: '旧名' } });
  });

  it('本名に当たらなければ別名表を引く（series）', async () => {
    const aliasFindUnique = vi.fn().mockResolvedValue({ name: '旧題', seriesId: 6 });
    const db = mockSeries(vi.fn().mockResolvedValue(null), vi.fn(), aliasFindUnique);
    expect(await lookupSeriesId('旧題', db as never)).toBe(6);
    expect(aliasFindUnique).toHaveBeenCalledWith({ where: { name: '旧題' } });
  });

  it('本名にも別名にも無ければ null（publisher / series）', async () => {
    const publisher = mockPublisher(vi.fn().mockResolvedValue(null), vi.fn());
    expect(await lookupPublisherId('未登録', publisher as never)).toBeNull();

    const series = mockSeries(vi.fn().mockResolvedValue(null), vi.fn());
    expect(await lookupSeriesId('未登録', series as never)).toBeNull();
  });

  it('NFD の name は NFC に正規化して検索する', async () => {
    const nfc = 'バラード'.normalize('NFC');
    const nfd = nfc.normalize('NFD');
    expect(nfd).not.toBe(nfc);

    const publisher = mockPublisher(vi.fn().mockResolvedValue(null), vi.fn());
    await lookupPublisherId(nfd, publisher as never);
    expect(publisher.publisher.findUnique).toHaveBeenCalledWith({ where: { name: nfc } });
    expect(publisher.publisherAlias.findUnique).toHaveBeenCalledWith({ where: { name: nfc } });

    const series = mockSeries(vi.fn().mockResolvedValue(null), vi.fn());
    await lookupSeriesId(nfd, series as never);
    expect(series.series.findUnique).toHaveBeenCalledWith({ where: { title: nfc } });
    expect(series.seriesAlias.findUnique).toHaveBeenCalledWith({ where: { name: nfc } });
  });
});

describe('lookupCreatorIds', () => {
  it('同名を全件返す（同名別人が居るかは呼び出し側が件数で判断する）', async () => {
    // resolveCreator の従来 findFirst（先頭 1 件）と違い、ここでは人物を推測しない
    const db = mockCreatorDb([{ id: 4 }, { id: 9 }]);
    expect(await lookupCreatorIds('Toriyama', db as never)).toEqual([4, 9]);
    expect(db.creator.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { name: 'Toriyama' } })
    );
  });

  it('0 件なら [] を返し、create を呼ばない', async () => {
    const db = mockCreatorDb([]);
    expect(await lookupCreatorIds('未登録', db as never)).toEqual([]);
    expect(db.creator.create).not.toHaveBeenCalled();
  });

  it('本名一致と別名一致の和集合を、本名を先に・重複を除いて返す', async () => {
    const db = mockCreatorDb([{ id: 4 }, { id: 9 }], [{ creatorId: 9 }, { creatorId: 15 }]);
    expect(await lookupCreatorIds('Toriyama', db as never)).toEqual([4, 9, 15]);
  });

  it('本名一致が無ければ別名一致だけを返す', async () => {
    const db = mockCreatorDb([], [{ creatorId: 5 }, { creatorId: 8 }]);
    expect(await lookupCreatorIds('ペンネーム', db as never)).toEqual([5, 8]);
  });

  it('NFD の name は NFC に正規化して検索する', async () => {
    const nfc = 'バラード'.normalize('NFC');
    const nfd = nfc.normalize('NFD');
    expect(nfd).not.toBe(nfc);

    const db = mockCreatorDb([]);
    await lookupCreatorIds(nfd, db as never);
    expect(db.creator.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { name: nfc } })
    );
    expect(db.creatorAlias.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { name: nfc } })
    );
  });
});
