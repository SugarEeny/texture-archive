// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import express from 'express';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { createTestDb } from '../test/createTestApp';
import { stubAuth } from '../test/stubAuth';
import { createMasterCsvRouter } from './masterCsv';
import { errorHandler } from '../middleware/errorHandler';
import { MASTER_CSV_LIMITS } from '../helpers/masterCsv/dto';

/**
 * tag / tagAlias / tagRelation / tagCategory を無条件に deleteMany するため専用 numbered DB を使う
 * （共有 test.db だと同時に走る他ファイルの行を消す）。
 */
const db = createTestDb('test127.db');

let dataDir = '';

// createTestApp は errorHandler を routes より先に登録する作りのため使えない（export.test.ts と同じ）
const app = express();
// 本番と同じ body-parser を載せる（Content-Type ガードの検証に必要）
app.use(
  '/api/master-csv',
  express.raw({ type: ['text/csv', 'text/plain'], limit: MASTER_CSV_LIMITS.maxBodyBytes })
);
app.use(express.json());
app.use(stubAuth());
app.use('/api', (req, res, next) => createMasterCsvRouter(db, dataDir)(req, res, next));
app.use(errorHandler);

async function cleanup() {
  await db.tagAlias.deleteMany();
  await db.tagRelation.deleteMany();
  await db.tag.deleteMany();
  await db.tagCategory.deleteMany();
}

beforeEach(async () => {
  await cleanup();
  dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ta-csv-tags-'));
});
afterEach(async () => {
  await cleanup();
  await fs.rm(dataDir, { recursive: true, force: true });
});

/**
 * 往復で壊れやすいものを全部混ぜた fixture。
 * カンマ / 引用符 / 絵文字 / 数式に見える値 / NFD / 区切り文字を含む別名 /
 * 「主たる親はあるが関係が無い」行 を1つの DB に同居させる。
 */
async function seedTricky() {
  const category = await db.tagCategory.create({ data: { name: 'ジャンル' } });
  const parent = await db.tag.create({ data: { title: '親タグ' } });
  await db.tag.create({
    data: {
      title: 'カンマ, と "引用" と 🎵',
      categoryId: category.id,
      aliases: { create: [{ name: 'A|B' }, { name: '=LOVE' }] }
    }
  });
  await db.tag.create({ data: { title: 'ばらーど'.normalize('NFD') } });
  // applyRemap が作り得る歪み: primary はあるが tag_relations が無い
  await db.tag.create({ data: { title: '関係の無い子', primaryParentId: parent.id } });
  await db.tag.create({
    data: {
      title: '普通の子',
      primaryParentId: parent.id,
      parents: { create: [{ parentId: parent.id }] }
    }
  });
  return { category, parent };
}

const exportCsv = (query = '') => request(app).get(`/api/master-csv/tags${query}`);

function post(kind: string, action: 'preview' | 'import', csv: string, baseline?: string) {
  const req = request(app)
    .post(`/api/master-csv/${kind}/${action}`)
    .set('Content-Type', 'text/csv');
  if (baseline !== undefined) req.set('X-Master-Csv-Baseline', baseline);
  return req.send(Buffer.from(csv, 'utf8'));
}

/** 下見してから取り込む（本番のフロントと同じ順序） */
async function roundTrip(csv: string) {
  const preview = await post('tags', 'preview', csv);
  const applied = await post('tags', 'import', csv, preview.body.baseline);
  return { preview, applied };
}

describe('GET /api/master-csv/tags', () => {
  it('既定は BOM 付き CRLF、plain は BOM なし LF で、それ以外のバイト列は一致する', async () => {
    await seedTricky();
    const excel = await exportCsv()
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    const plain = await exportCsv('?profile=plain')
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    const excelBody = excel.body as Buffer;
    const plainBody = plain.body as Buffer;

    expect([...excelBody.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect([...plainBody.subarray(0, 3)]).not.toEqual([0xef, 0xbb, 0xbf]);
    expect(plainBody.includes('\r')).toBe(false);
    // BOM と改行を除けば完全に同じ
    expect(
      excelBody
        .toString('utf8')
        .replace(/^\ufeff/, '')
        .replace(/\r\n/g, '\n')
    ).toBe(plainBody.toString('utf8'));
  });

  it('ファイル名と Content-Type を返す', async () => {
    await seedTricky();
    const res = await exportCsv();
    expect(res.headers['content-type']).toMatch(/text\/csv; charset=utf-8/);
    expect(res.headers['content-disposition']).toMatch(/ta-tags-\d{8}-\d{6}\.csv/);
  });

  it('2回書き出すと本文が一致する（順序が決定的）', async () => {
    await seedTricky();
    const first = await exportCsv();
    const second = await exportCsv();
    expect(first.text).toBe(second.text);
  });

  it('未知の profile は 400、未知の種目は 404', async () => {
    expect((await exportCsv('?profile=utf8')).status).toBe(400);
    expect((await request(app).get('/api/master-csv/creators')).status).toBe(404);
  });
});

describe('往復の不動点性', () => {
  it('書き出したものを無編集で戻すと「変更なし」で通る', async () => {
    // この機能の第一原理。ここが崩れると、人が触っていない行が勝手に書き換わる
    await seedTricky();
    const csv = (await exportCsv()).text;
    const { preview, applied } = await roundTrip(csv);
    expect(preview.body.errors).toEqual([]);
    expect(preview.body.summary).toMatchObject({ created: 0, updated: 0, unchanged: 5 });
    expect(preview.body.diffs).toEqual([]);
    expect(applied.status).toBe(200);
    expect(applied.body.summary.updated).toBe(0);
  });

  it('plain で書き出したものも無編集で戻せる', async () => {
    await seedTricky();
    const csv = (await exportCsv('?profile=plain')).text;
    const preview = await post('tags', 'preview', csv);
    expect(preview.body.errors).toEqual([]);
    expect(preview.body.diffs).toEqual([]);
  });

  it('取り込んだ後に書き出しても同じ内容になる', async () => {
    await seedTricky();
    const before = (await exportCsv()).text;
    await roundTrip(before);
    expect((await exportCsv()).text).toBe(before);
  });
});

describe('POST /api/master-csv/tags/preview', () => {
  it('検証エラーは 400 ではなく 200 の本体で返し、1行も書かない', async () => {
    await seedTricky();
    const before = await db.tag.count();
    const res = await post('tags', 'preview', 'id,title\r\n999999,X\r\n');
    expect(res.status).toBe(200);
    expect(res.body.errors[0]).toMatchObject({ line: 2, column: 'id' });
    expect(await db.tag.count()).toBe(before);
  });

  it('封筒レベルの失敗は 400 で返す', async () => {
    const shiftJis = Buffer.from([0x69, 0x64, 0x0a, 0x83, 0x5e]);
    const res = await request(app)
      .post('/api/master-csv/tags/preview')
      .set('Content-Type', 'text/csv')
      .send(shiftJis);
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/CSV UTF-8/);
  });

  it('Content-Type が無い POST を 400 にする（500 に化けさせない）', async () => {
    const res = await request(app).post('/api/master-csv/tags/preview').send();
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/text\/csv/);
  });

  it('親の列の差分に、指しているタグの名前を ID と一緒に載せる', async () => {
    const costume = await db.tag.create({ data: { title: '衣装' } });
    const school = await db.tag.create({ data: { title: '学校' } });
    const uniform = await db.tag.create({
      data: { title: '制服', parents: { create: [{ parentId: costume.id }] } }
    });
    // 同じ CSV で親の名前も変える。左は変更前、右は変更後の名前になる
    const csv =
      'id,title,parent_ids,primary_parent_id\r\n' +
      `${costume.id},コスチューム,,\r\n` +
      `${uniform.id},制服,${costume.id}|${school.id},${costume.id}\r\n`;
    const res = await post('tags', 'preview', csv);
    expect(res.body.errors).toEqual([]);
    const row = res.body.diffs.find((d: { id: number }) => d.id === uniform.id);
    expect(row.fields).toEqual([
      {
        column: 'parent_ids',
        before: `${costume.id}`,
        after: `${costume.id}|${school.id}`,
        refs: {
          before: [{ id: costume.id, name: '衣装' }],
          after: [
            { id: costume.id, name: 'コスチューム' },
            { id: school.id, name: '学校' }
          ]
        }
      },
      {
        column: 'primary_parent_id',
        before: '',
        after: `${costume.id}`,
        refs: { before: [], after: [{ id: costume.id, name: 'コスチューム' }] }
      }
    ]);
    // ID を使わない列には付けない
    const renamed = res.body.diffs.find((d: { id: number }) => d.id === costume.id);
    expect(renamed.fields).toEqual([{ column: 'title', before: '衣装', after: 'コスチューム' }]);
  });

  it('同じ ID が複数の行にあるエラーに、登録済みの名前を添える', async () => {
    const tag = await db.tag.create({ data: { title: '制服' } });
    const res = await post('tags', 'preview', `id,title\r\n${tag.id},A\r\n${tag.id},B\r\n`);
    expect(res.body.errors[0].message).toBe(
      `id ${tag.id}（制服）が複数の行にあります（2行目と3行目）`
    );
  });

  it('無視した列を返す', async () => {
    const tag = await db.tag.create({ data: { title: 'A' } });
    const res = await post('tags', 'preview', `id,title,memo\r\n${tag.id},A,あとで\r\n`);
    expect(res.body.ignoredColumns).toEqual(['memo']);
  });
});

describe('POST /api/master-csv/tags/import', () => {
  it('下見を通らない取り込みを 400 で断る', async () => {
    const tag = await db.tag.create({ data: { title: 'A' } });
    const res = await request(app)
      .post('/api/master-csv/tags/import')
      .set('Content-Type', 'text/csv')
      .send(Buffer.from(`id,title\r\n${tag.id},B\r\n`, 'utf8'));
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('先に下見をしてください');
    expect((await db.tag.findUnique({ where: { id: tag.id } }))?.title).toBe('A');
  });

  it('エラーがあれば 400 を返し、件数も内容も変えない', async () => {
    await seedTricky();
    const before = await db.tag.count();
    const csv = 'id,title\r\n999999,X\r\n';
    const preview = await post('tags', 'preview', csv);
    const res = await post('tags', 'import', csv, preview.body.baseline);
    expect(res.status).toBe(400);
    expect(res.body.errors).toHaveLength(1);
    expect(await db.tag.count()).toBe(before);
  });

  it('新規と更新を1トランザクションで書く', async () => {
    const category = await db.tagCategory.create({ data: { name: 'ジャンル' } });
    const tag = await db.tag.create({ data: { title: 'A' } });
    const csv = `id,title,category\r\n${tag.id},A2,ジャンル\r\n,新しいタグ,\r\n`;
    const { applied } = await roundTrip(csv);
    expect(applied.status).toBe(200);
    expect(applied.body.summary).toMatchObject({ created: 1, updated: 1 });
    const rows = await db.tag.findMany({ orderBy: { id: 'asc' } });
    expect(rows.map((r) => r.title)).toEqual(['A2', '新しいタグ']);
    expect(rows[0]?.categoryId).toBe(category.id);
  });

  it('CSV に無い行は消さない', async () => {
    const a = await db.tag.create({ data: { title: 'A' } });
    await db.tag.create({ data: { title: 'B' } });
    const { applied } = await roundTrip(`id,title\r\n${a.id},A2\r\n`);
    expect(applied.body.summary.untouched).toBe(1);
    expect(await db.tag.count()).toBe(2);
  });

  it('下見の後に対象行が別経路で変わっていたら 409 で止める', async () => {
    const tag = await db.tag.create({ data: { title: 'A' } });
    const csv = `id,title\r\n${tag.id},A2\r\n`;
    const preview = await post('tags', 'preview', csv);
    // 別のタブや API キー経由の変更を模す
    await db.tag.update({ where: { id: tag.id }, data: { title: '横から変更' } });
    const res = await post('tags', 'import', csv, preview.body.baseline);
    expect(res.status).toBe(409);
    expect((await db.tag.findUnique({ where: { id: tag.id } }))?.title).toBe('横から変更');
    // 409 で止まるときはバックアップも作らない（実機確認で残っていたのを直した）
    await expect(fs.readdir(path.join(dataDir, 'backups'))).rejects.toThrow();
  });

  it('CSV が名指ししていない行が増えても 409 にしない', async () => {
    // tagResolver は作品保存のたびに未知の名前のタグを作る。
    // 母集団を全件にすると、無関係な1件で取り込みが実用にならなくなる
    const tag = await db.tag.create({ data: { title: 'A' } });
    const csv = `id,title\r\n${tag.id},A2\r\n`;
    const preview = await post('tags', 'preview', csv);
    await db.tag.create({ data: { title: '作品保存で自動作成されたタグ' } });
    const res = await post('tags', 'import', csv, preview.body.baseline);
    expect(res.status).toBe(200);
  });

  it('既定でバックアップを作り、ファイル名を返す', async () => {
    const tag = await db.tag.create({ data: { title: 'A' } });
    const { applied } = await roundTrip(`id,title\r\n${tag.id},A2\r\n`);
    expect(applied.body.backupFile).toMatch(/^ta-backup-\d{8}-\d{6}\.db$/);
    expect(await fs.readdir(path.join(dataDir, 'backups'))).toHaveLength(1);
  });

  it('backup=0 ならバックアップを作らない', async () => {
    const tag = await db.tag.create({ data: { title: 'A' } });
    const csv = `id,title\r\n${tag.id},A2\r\n`;
    const preview = await post('tags', 'preview', csv);
    const res = await request(app)
      .post('/api/master-csv/tags/import?backup=0')
      .set('Content-Type', 'text/csv')
      .set('X-Master-Csv-Baseline', preview.body.baseline)
      .send(Buffer.from(csv, 'utf8'));
    expect(res.status).toBe(200);
    expect(res.body.backupFile).toBeNull();
    await expect(fs.readdir(path.join(dataDir, 'backups'))).rejects.toThrow();
  });

  it('バックアップに失敗したら 500 で止め、1行も書かない', async () => {
    // 「取る」と言って取れないまま書くのが最悪の結末なので fail-closed にしてある。
    // 置き場を作れない状況を、data ディレクトリの位置にファイルを置いて作る
    const blocked = path.join(dataDir, 'blocked');
    await fs.writeFile(blocked, 'not a directory');
    const tag = await db.tag.create({ data: { title: 'A' } });
    const csv = `id,title\r\n${tag.id},A2\r\n`;
    const preview = await post('tags', 'preview', csv);
    const previousDataDir = dataDir;
    dataDir = blocked;
    const res = await post('tags', 'import', csv, preview.body.baseline);
    dataDir = previousDataDir;
    expect(res.status).toBe(500);
    expect((await db.tag.findUnique({ where: { id: tag.id } }))?.title).toBe('A');
  });

  it('古い世代を消して 20 件に保つ', async () => {
    const dir = path.join(dataDir, 'backups');
    await fs.mkdir(dir, { recursive: true });
    for (let i = 0; i < 20; i++) {
      await fs.writeFile(
        path.join(dir, `ta-backup-20260101-${String(i).padStart(6, '0')}.db`),
        'x'
      );
    }
    const tag = await db.tag.create({ data: { title: 'A' } });
    await roundTrip(`id,title\r\n${tag.id},A2\r\n`);
    // 21件目を作った直後に最も古い1件が消える
    expect(await fs.readdir(dir)).toHaveLength(20);
  });

  it('検証エラーで止まるときはバックアップを作らない', async () => {
    // ①検証 → ②バックアップ の順序でなければ、エラーのたびに控えだけが溜まる
    await db.tag.create({ data: { title: 'A' } });
    const csv = 'id,title\r\n999999,X\r\n';
    const preview = await post('tags', 'preview', csv);
    await post('tags', 'import', csv, preview.body.baseline);
    await expect(fs.readdir(path.join(dataDir, 'backups'))).rejects.toThrow();
  });
});

describe('POST /api/master-csv/:kind/export（選んだ行だけの書き出し）', () => {
  const exportSelected = (kind: string, body: object) =>
    request(app).post(`/api/master-csv/${kind}/export`).send(body);

  it('指定した ID の行だけを、全件と同じ列・ID 順で書き出す', async () => {
    const { parent } = await seedTricky();
    const all = (await exportCsv('?profile=plain')).text.trimEnd().split('\n');
    const child = await db.tag.findFirstOrThrow({ where: { title: '普通の子' } });
    const res = await exportSelected('tags', { ids: [child.id, parent.id], profile: 'plain' });
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/csv; charset=utf-8/);
    expect(res.headers['content-disposition']).toMatch(/ta-tags-\d{8}-\d{6}\.csv/);
    const lines = res.text.trimEnd().split('\n');
    expect(lines).toEqual([
      all[0],
      all.find((l) => l.startsWith(`"${parent.id}",`)),
      all.find((l) => l.startsWith(`"${child.id}",`))
    ]);
    // 親が選ばれていなくても、子の行には親の名前が入る
    const only = await exportSelected('tags', { ids: [child.id], profile: 'plain' });
    expect(only.text).toContain('親タグ');
  });

  it('無編集で取り込むと変更なしになり、入っていないタグはそのまま残る', async () => {
    const { parent } = await seedTricky();
    const csv = (await exportSelected('tags', { ids: [parent.id] })).text;
    const res = await post('tags', 'preview', csv);
    expect(res.body.errors).toEqual([]);
    expect(res.body.summary).toEqual({ created: 0, updated: 0, unchanged: 1, untouched: 4 });
  });

  it('もう無い ID は飛ばす', async () => {
    const tag = await db.tag.create({ data: { title: 'A' } });
    const res = await exportSelected('tags', { ids: [tag.id, tag.id + 1000], profile: 'plain' });
    expect(res.text.trimEnd().split('\n')).toHaveLength(2);
  });

  it('カテゴリーでも使える', async () => {
    await db.tagCategory.create({ data: { name: 'A' } });
    const b = await db.tagCategory.create({ data: { name: 'B' } });
    const res = await exportSelected('tag-categories', { ids: [b.id], profile: 'plain' });
    expect(res.text).toBe(`"id","name","auto_split","tag_count"\n"${b.id}","B","","0"\n`);
  });

  it('ids が無い・空・数でない要求は 400（黙って全件を返さない）', async () => {
    for (const body of [{}, { ids: [] }, { ids: '1' }, { ids: ['1'] }, { ids: [1.5] }]) {
      expect((await exportSelected('tags', body)).status).toBe(400);
    }
    expect((await exportSelected('tags', { ids: [1], profile: 'x' })).status).toBe(400);
    expect((await exportSelected('nope', { ids: [1] })).status).toBe(404);
  });
});

describe('登録済みの新規の行をスキップする', () => {
  it('名前と主たる親が同じタグがあれば、その行だけ飛ばして残りを取り込む', async () => {
    const parent = await db.tag.create({ data: { title: '衣装' } });
    const child = await db.tag.create({
      data: {
        title: '制服',
        primaryParentId: parent.id,
        parents: { create: [{ parentId: parent.id }] }
      }
    });
    const csv =
      'id,title,aliases,parent_ids,primary_parent_id\r\n' +
      `,制服,せいふく,${parent.id},${parent.id}\r\n` +
      ',新しいタグ,,,\r\n';
    const { preview, applied } = await roundTrip(csv);
    expect(preview.body.errors).toEqual([]);
    expect(preview.body.skipped).toEqual([
      { line: 2, label: '制服', reason: 'same', existing: { id: child.id, name: '制服' } }
    ]);
    // スキップの相手は CSV に出てきたタグなので「CSV に無い既存」に数えない
    expect(preview.body.summary).toEqual({ created: 1, updated: 0, unchanged: 0, untouched: 1 });
    expect(applied.status).toBe(200);
    const rows = await db.tag.findMany({ include: { aliases: true }, orderBy: { id: 'asc' } });
    expect(rows.map((r) => r.title)).toEqual(['衣装', '制服', '新しいタグ']);
    // 飛ばした行の内容は反映しない
    expect(rows[1]?.aliases).toEqual([]);
  });

  it('別名として登録済みの名前も飛ばす', async () => {
    const tag = await db.tag.create({
      data: { title: '水着', aliases: { create: [{ name: 'みずぎ' }] } }
    });
    const res = await post('tags', 'preview', 'id,title\r\n,みずぎ\r\n');
    expect(res.body.errors).toEqual([]);
    expect(res.body.skipped).toEqual([
      { line: 2, label: 'みずぎ', reason: 'alias', existing: { id: tag.id, name: '水着' } }
    ]);
  });

  it('同じ名前でも主たる親が違えば、別のタグとして作る', async () => {
    const parent = await db.tag.create({ data: { title: '衣装' } });
    await db.tag.create({ data: { title: '制服' } });
    const csv = `id,title,parent_ids,primary_parent_id\r\n,制服,${parent.id},${parent.id}\r\n`;
    const { preview, applied } = await roundTrip(csv);
    expect(preview.body.skipped).toEqual([]);
    expect(applied.body.summary.created).toBe(1);
  });

  it('飛ばす行のカテゴリーが存在しなくても、取り込みを止めない', async () => {
    await db.tag.create({ data: { title: 'A' } });
    const csv = 'id,title,category\r\n,A,無いカテゴリー\r\n,B,\r\n';
    const res = await post('tags', 'preview', csv);
    expect(res.body.errors).toEqual([]);
    expect(res.body.skipped).toHaveLength(1);
  });

  it('同じ CSV を 2 回取り込んでもタグは増えない', async () => {
    const csv = 'id,title,aliases\r\n,A,えー\r\n,B,\r\n';
    await roundTrip(csv);
    // 控えの名前は秒単位で、同じ秒の 2 回目は上書きせず止まる
    await fs.rm(path.join(dataDir, 'backups'), { recursive: true });
    const { applied } = await roundTrip(csv);
    expect(applied.body.summary.created).toBe(0);
    expect(applied.body.skipped).toHaveLength(2);
    expect(await db.tag.count()).toBe(2);
  });

  it('id のある行を登録済みの名前へ変える編集は、今までどおり止める', async () => {
    const a = await db.tag.create({ data: { title: 'A' } });
    await db.tag.create({ data: { title: 'B' } });
    const res = await post('tags', 'preview', `id,title\r\n${a.id},B\r\n`);
    expect(res.body.errors).toHaveLength(1);
    expect(res.body.skipped).toEqual([]);
  });

  it('新規の行どうしが同じ名前なら止める', async () => {
    const res = await post('tags', 'preview', 'id,title\r\n,A\r\n,A\r\n');
    expect(res.body.errors).toHaveLength(1);
    expect(res.body.skipped).toEqual([]);
  });

  it('同じ CSV の改名で現れる名前は登録済みとみなさず、止める', async () => {
    const a = await db.tag.create({ data: { title: 'A' } });
    const res = await post('tags', 'preview', `id,title\r\n${a.id},X\r\n,X\r\n`);
    expect(res.body.errors).toHaveLength(1);
    expect(res.body.skipped).toEqual([]);
  });

  it('同じ CSV の改名で空いた名前は、新規の行が名乗れる', async () => {
    const a = await db.tag.create({ data: { title: 'A' } });
    const { applied } = await roundTrip(`id,title\r\n${a.id},A2\r\n,A\r\n`);
    expect(applied.body.skipped).toEqual([]);
    expect((await db.tag.findMany({ orderBy: { id: 'asc' } })).map((r) => r.title)).toEqual([
      'A2',
      'A'
    ]);
  });

  it('下見で新規だった名前が、取り込みの前に登録されたら 409 で止める', async () => {
    // 黙って飛ばすと、下見で「新規」と見せたものと結果が食い違う
    const csv = 'id,title\r\n,A\r\n';
    const preview = await post('tags', 'preview', csv);
    expect(preview.body.summary.created).toBe(1);
    await db.tag.create({ data: { title: 'A' } });
    const res = await post('tags', 'import', csv, preview.body.baseline);
    expect(res.status).toBe(409);
    expect(await db.tag.count()).toBe(1);
  });
});
