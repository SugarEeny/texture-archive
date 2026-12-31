// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createTestDb } from '../../../test/createTestApp';
import { planTagCategories } from './planTagCategories';
import { categoryRowsToCsv, loadTagCategorySnapshot } from './index';
import { formatCsv } from '../../csv/formatCsv';

/**
 * tagCategory を無条件に deleteMany するため専用 numbered DB を使う
 * （共有 test.db だと同時に走る他ファイルの行を消す）。
 * tag も消すのは categoryId の FK が Restrict で、残っていると削除できないため。
 */
const db = createTestDb('test128.db');

async function cleanup() {
  await db.tag.deleteMany();
  await db.tagCategory.deleteMany();
}

beforeEach(cleanup);
afterEach(cleanup);

/** 下見して、エラーが無ければ1トランザクションで適用する */
async function apply(csv: string) {
  const plan = await planTagCategories(db, csv);
  if (plan.errors.length === 0) {
    await db.$transaction(async (tx) => {
      const inTx = await planTagCategories(tx, csv);
      await inTx.commit(tx);
    });
  }
  return plan;
}

async function names(): Promise<string[]> {
  const rows = await db.tagCategory.findMany({ select: { name: true }, orderBy: { id: 'asc' } });
  return rows.map((r) => r.name);
}

/** いまの内容を書き出した CSV（＝無編集で戻すファイル） */
async function exported(): Promise<string> {
  return formatCsv(categoryRowsToCsv(await loadTagCategorySnapshot(db)), { eol: '\r\n' });
}

describe('planTagCategories', () => {
  it('書き出したものを無編集で戻すと変更なしになる', async () => {
    await db.tagCategory.create({ data: { name: 'ジャンル' } });
    await db.tagCategory.create({ data: { name: '属性' } });
    const plan = await planTagCategories(db, await exported());
    expect(plan.errors).toEqual([]);
    expect(plan.summary).toMatchObject({ created: 0, updated: 0, unchanged: 2 });
    expect(plan.diffs).toEqual([]);
  });

  it('名前の入れ替えが通る（センチネル 2 パス）', async () => {
    // name は NOT NULL + UNIQUE なので NULL へ退避できない。
    // 行ごとの UPDATE では必ず落ちる組み合わせ
    const a = await db.tagCategory.create({ data: { name: 'A' } });
    const b = await db.tagCategory.create({ data: { name: 'B' } });
    const plan = await apply(`id,name\r\n${a.id},B\r\n${b.id},A\r\n`);
    expect(plan.errors).toEqual([]);
    expect(await names()).toEqual(['B', 'A']);
  });

  it('適用後に名前が重複する編集を弾く', async () => {
    const a = await db.tagCategory.create({ data: { name: 'A' } });
    await db.tagCategory.create({ data: { name: 'B' } });
    const plan = await planTagCategories(db, `id,name\r\n${a.id},B\r\n`);
    expect(plan.errors.map((e) => e.message)).toEqual(['同じ名前のカテゴリーが複数あります: B']);
  });

  it('CSV に無い行は残す（削除しない）', async () => {
    const a = await db.tagCategory.create({ data: { name: 'A' } });
    await db.tagCategory.create({ data: { name: 'B' } });
    const plan = await apply(`id,name\r\n${a.id},A2\r\n`);
    expect(plan.summary.untouched).toBe(1);
    expect((await names()).sort()).toEqual(['A2', 'B']);
  });

  it('id が空の行を新規作成する', async () => {
    const plan = await apply('id,name\r\n,新しいカテゴリー\r\n');
    expect(plan.summary.created).toBe(1);
    expect(await names()).toEqual(['新しいカテゴリー']);
  });

  it('登録済みの名前の新規の行は飛ばし、残りを作る', async () => {
    const a = await db.tagCategory.create({ data: { name: 'ジャンル' } });
    const plan = await apply('id,name\r\n,ジャンル\r\n,衣装\r\n');
    expect(plan.errors).toEqual([]);
    expect(plan.skipped).toEqual([
      { line: 2, label: 'ジャンル', reason: 'same', existing: { id: a.id, name: 'ジャンル' } }
    ]);
    expect(plan.summary).toEqual({ created: 1, updated: 0, unchanged: 0, untouched: 0 });
    // 指紋の母集団に入れる（下見の後に変わったら 409 にするため）
    expect(plan.touchedIds).toEqual([a.id]);
    expect(await names()).toEqual(['ジャンル', '衣装']);
  });

  it('同じ CSV の改名で現れる名前・新規の行どうしの重複は止める', async () => {
    const a = await db.tagCategory.create({ data: { name: 'A' } });
    const renamed = await planTagCategories(db, `id,name\r\n${a.id},X\r\n,X\r\n`);
    expect(renamed.errors).toHaveLength(1);
    const twice = await planTagCategories(db, 'id,name\r\n,Y\r\n,Y\r\n');
    expect(twice.errors).toHaveLength(1);
    expect([...renamed.skipped, ...twice.skipped]).toEqual([]);
  });

  it('存在しない id を行番号つきで弾く', async () => {
    const plan = await planTagCategories(db, 'id,name\r\n999,X\r\n');
    expect(plan.errors).toEqual([
      { line: 2, column: 'id', message: 'id 999 のカテゴリーは存在しません' }
    ]);
  });

  it('同じ id が複数の行にあるエラーに、登録済みの名前を添える', async () => {
    const a = await db.tagCategory.create({ data: { name: 'ジャンル' } });
    const plan = await planTagCategories(db, `id,name\r\n${a.id},X\r\n${a.id},Y\r\n`);
    expect(plan.errors[0]?.message).toBe(
      `id ${a.id}（ジャンル）が複数の行にあります（2行目と3行目）`
    );
  });

  it('名前を空にする編集を弾く', async () => {
    const a = await db.tagCategory.create({ data: { name: 'A' } });
    const plan = await planTagCategories(db, `id,name\r\n${a.id},\r\n`);
    expect(plan.errors[0]?.message).toBe('カテゴリー名は必須です');
  });

  it('tag_count の書き換えは警告にして取り込みを止めない', async () => {
    const category = await db.tagCategory.create({ data: { name: 'A' } });
    const plan = await apply(`id,name,tag_count\r\n${category.id},A2,999\r\n`);
    expect(plan.errors).toEqual([]);
    expect(plan.warnings[0]?.column).toBe('tag_count');
    expect(await names()).toEqual(['A2']);
  });

  it('書き換えられる列が無い CSV を弾く', async () => {
    // 書き換えられる列（name / auto_split）を全部落とすと、何も変えられない CSV になる
    const category = await db.tagCategory.create({ data: { name: 'A' } });
    await expect(planTagCategories(db, `id,tag_count\r\n${category.id},0\r\n`)).rejects.toThrow(
      '編集対象の列がありません'
    );
    expect(await names()).toEqual(['A']);
  });

  it('NFD で書かれた名前を NFC へ寄せる', async () => {
    const nfd = 'ばらーど'.normalize('NFD');
    expect(nfd).not.toBe('ばらーど');
    await apply(`id,name\r\n,${nfd}\r\n`);
    expect(await names()).toEqual(['ばらーど']);
  });

  it('使用中のカテゴリーでも名前を変えられる', async () => {
    const category = await db.tagCategory.create({ data: { name: 'A' } });
    await db.tag.create({ data: { title: 'T', categoryId: category.id } });
    await apply(`id,name\r\n${category.id},A2\r\n`);
    expect(await names()).toEqual(['A2']);
  });

  describe('auto_split（括弧の中に来たら分ける印）', () => {
    const flags = async () => {
      const rows = await db.tagCategory.findMany({ orderBy: { id: 'asc' } });
      return rows.map((r) => [r.name, r.autoSplit]);
    };

    it('書き出しに載り、付け外しと新規の両方で効く。空欄は外す', async () => {
      const a = await db.tagCategory.create({ data: { name: 'A', autoSplit: true } });
      const b = await db.tagCategory.create({ data: { name: 'B' } });
      expect(await exported()).toContain(`"${a.id}","A","true","0"\r\n"${b.id}","B","","0"`);
      const plan = await apply(`id,name,auto_split\r\n${a.id},A,\r\n${b.id},B,true\r\n,C,TRUE\r\n`);
      expect(plan.errors).toEqual([]);
      expect(await flags()).toEqual([
        ['A', false],
        ['B', true],
        ['C', true]
      ]);
    });

    it('列が無ければ今の印を変えない', async () => {
      const a = await db.tagCategory.create({ data: { name: 'A', autoSplit: true } });
      await apply(`id,name\r\n${a.id},A2\r\n`);
      expect(await flags()).toEqual([['A2', true]]);
    });

    it('読めない値は行番号つきで弾く', async () => {
      const plan = await planTagCategories(db, 'id,name,auto_split\r\n,A,はい\r\n');
      expect(plan.errors).toEqual([
        {
          line: 2,
          column: 'auto_split',
          message: 'auto_split は true か空欄で書いてください: はい'
        }
      ]);
    });
  });
});
