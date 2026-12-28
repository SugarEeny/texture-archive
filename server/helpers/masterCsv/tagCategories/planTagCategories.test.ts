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

  it('存在しない id を行番号つきで弾く', async () => {
    const plan = await planTagCategories(db, 'id,name\r\n999,X\r\n');
    expect(plan.errors).toEqual([
      { line: 2, column: 'id', message: 'id 999 のカテゴリーは存在しません' }
    ]);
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
    // カテゴリーの書き換え可能列は name だけなので、落とすと何も変えられない CSV になる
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
});
