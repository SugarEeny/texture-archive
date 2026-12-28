// @vitest-environment node
import { describe, it, expect, vi } from 'vitest';
import { lookupTagIds, resolveTagIds, resolveUniqueTagIds } from './tagResolver';

const makeDb = (
  options: {
    aliases?: { tagId: number }[];
    tag?: { id: number } | null;
    created?: { id: number };
  } = {}
) => ({
  tagAlias: { findMany: vi.fn().mockResolvedValue(options.aliases ?? []) },
  tag: {
    findFirst: vi.fn().mockResolvedValue(options.tag ?? null),
    create: vi.fn().mockResolvedValue(options.created ?? { id: 99 })
  }
});

describe('resolveTagIds', () => {
  it('id のみの場合はその id だけを返し、別名は引かない', async () => {
    const db = makeDb();
    expect(await resolveTagIds({ id: 11 }, db as never)).toEqual([11]);
    expect(db.tagAlias.findMany).not.toHaveBeenCalled();
  });

  it('別名が無ければ既存タグの id を返す', async () => {
    const db = makeDb({ tag: { id: 6 } });
    expect(await resolveTagIds({ name: 'action' }, db as never)).toEqual([6]);
    expect(db.tag.findFirst).toHaveBeenCalledWith({ where: { title: 'action' } });
    expect(db.tag.create).not.toHaveBeenCalled();
  });

  it('別名も既存タグも無ければ新規作成して id を返す', async () => {
    const db = makeDb({ created: { id: 25 } });
    expect(await resolveTagIds({ name: 'new-tag' }, db as never)).toEqual([25]);
    expect(db.tag.create).toHaveBeenCalledWith({ data: { title: 'new-tag' } });
  });

  it('id も name も無い場合は空配列を返す', async () => {
    const db = makeDb();
    expect(await resolveTagIds({}, db as never)).toEqual([]);
  });

  // 別名 → タグ本体 の順で見る。逆順だと「分割で消した旧名」がタグ本体として
  // 再ヒット／新規作成され、統合・分割の結果が保存のたびに巻き戻る
  it('別名はタグ本体より優先される', async () => {
    const db = makeDb({ aliases: [{ tagId: 3 }], tag: { id: 6 } });
    expect(await resolveTagIds({ name: '佐藤太郎' }, db as never)).toEqual([3]);
    expect(db.tag.findFirst).not.toHaveBeenCalled();
    expect(db.tag.create).not.toHaveBeenCalled();
  });

  it('同じ名前の別名が複数行ある（分割）場合は全ての tagId を返す', async () => {
    const db = makeDb({ aliases: [{ tagId: 3 }, { tagId: 4 }] });
    expect(await resolveTagIds({ name: '佐藤太郎(制服)' }, db as never)).toEqual([3, 4]);
  });

  it('NFD の name は NFC に正規化して別名を検索する', async () => {
    // macOS ファイル名由来の NFD（ハ + U+3099）でも NFC 保存の別名にマッチさせる
    const nfc = 'バラード'.normalize('NFC');
    const nfd = nfc.normalize('NFD');
    expect(nfd).not.toBe(nfc); // 前提: 入力が本当に NFD であること

    const db = makeDb({ aliases: [{ tagId: 8 }] });
    expect(await resolveTagIds({ name: nfd }, db as never)).toEqual([8]);
    expect(db.tagAlias.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { name: nfc } })
    );
  });

  it('新規作成する name も NFC に正規化する', async () => {
    const nfc = 'バラード'.normalize('NFC');
    const db = makeDb({ created: { id: 40 } });
    await resolveTagIds({ name: nfc.normalize('NFD') }, db as never);
    expect(db.tag.create).toHaveBeenCalledWith({ data: { title: nfc } });
  });
});

describe('resolveUniqueTagIds', () => {
  it('入力間で ID が重複しても 1 度だけ返す', async () => {
    // 1入力 → N ID になったことで、別々の入力が同じタグへ落ちることがある
    const db = makeDb({ aliases: [{ tagId: 3 }, { tagId: 4 }] });
    const ids = await resolveUniqueTagIds([{ name: '別名A' }, { name: '別名B' }], db as never);
    expect(ids).toEqual([3, 4]);
  });

  it('解決できない入力は無視する', async () => {
    const db = makeDb({ created: { id: 7 } });
    expect(await resolveUniqueTagIds([{}, { name: 'tag' }], db as never)).toEqual([7]);
  });

  it('空配列なら空配列を返す', async () => {
    const db = makeDb();
    expect(await resolveUniqueTagIds([], db as never)).toEqual([]);
  });
});

/**
 * 作らずに引くだけの口。採録の解決（候補提示だけで書かない）が resolveTagIds と
 * **同じ優先順（別名 → タグ本体）**を共有するために切り出してある。
 */
describe('lookupTagIds', () => {
  it('別名が複数行なら全ての tagId を返し、タグ本体は引かない', async () => {
    const db = makeDb({ aliases: [{ tagId: 3 }, { tagId: 4 }], tag: { id: 6 } });
    expect(await lookupTagIds('佐藤太郎(制服)', db as never)).toEqual([3, 4]);
    expect(db.tag.findFirst).not.toHaveBeenCalled();
  });

  it('別名が無ければタグ本体の id を 1 件返す', async () => {
    const db = makeDb({ tag: { id: 6 } });
    expect(await lookupTagIds('action', db as never)).toEqual([6]);
    expect(db.tag.findFirst).toHaveBeenCalledWith({ where: { title: 'action' } });
  });

  it('どちらも無ければ [] を返し、tag.create を呼ばない', async () => {
    // 「未登録」を空配列で表す。null にしないのは 1 入力 → N ID の形を resolveTagIds と揃えるため
    const db = makeDb();
    expect(await lookupTagIds('unknown', db as never)).toEqual([]);
    expect(db.tag.create).not.toHaveBeenCalled();
  });

  it('NFD の name は NFC に正規化して検索する', async () => {
    const nfc = 'バラード'.normalize('NFC');
    const nfd = nfc.normalize('NFD');
    expect(nfd).not.toBe(nfc);

    const db = makeDb({ aliases: [{ tagId: 8 }] });
    expect(await lookupTagIds(nfd, db as never)).toEqual([8]);
    expect(db.tagAlias.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { name: nfc } })
    );
  });
});

describe('resolveTagIds と lookupTagIds の関係（回帰）', () => {
  it('lookup が空のときだけ新規作成する', async () => {
    // 別名あり / 本体あり では create を呼ばず、どちらも無いときだけ 1 回呼ぶ
    const withAlias = makeDb({ aliases: [{ tagId: 3 }] });
    await resolveTagIds({ name: 'x' }, withAlias as never);
    expect(withAlias.tag.create).not.toHaveBeenCalled();

    const withTag = makeDb({ tag: { id: 6 } });
    await resolveTagIds({ name: 'x' }, withTag as never);
    expect(withTag.tag.create).not.toHaveBeenCalled();

    const empty = makeDb({ created: { id: 25 } });
    expect(await resolveTagIds({ name: 'x' }, empty as never)).toEqual([25]);
    expect(empty.tag.create).toHaveBeenCalledTimes(1);
  });
});
