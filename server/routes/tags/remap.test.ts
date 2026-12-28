// @vitest-environment node
/**
 * タグの統合・分割 API（`POST /api/tags/remap/preview` と `POST /api/tags/remap`）。
 *
 * tag / content を `deleteMany` するため共有 `prisma/test.db` は使えない（並列衝突する）。
 * 専用 numbered DB は **test72** — test69 は `helpers/tags/applyRemap.test.ts`、
 * test70 は `helpers/tagRedirect.test.ts` が占有しており、test71 は並行作業中の
 * 別テストが押さえているため、その次の空き番号を採った。
 *
 * ルータは束ねファイル（`createTagsRouter`）越しに叩く。remap を crud より先に
 * 登録していないと `/tags/:id` が `/tags/remap` を飲み込むため、その配線ごと固定する。
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import os from 'os';
import fs from 'fs';
import path from 'path';
import { createDb, type Prisma, type PrismaClient } from '../../helpers/prismaClient';
import { createTagsRouter } from '../tags';
import { createTagsRemapRouter } from './remap';
import { stubAuth } from '../../test/stubAuth';
import { errorHandler } from '../../middleware/errorHandler';
import { requiredScopeFor } from '../../helpers/apiScopeRules';

const testDbPath = path.resolve(__dirname, '../../../prisma/test72.db');
const db = createDb(`file:${testDbPath}`);
// タグ画像の掃除を実ファイルで確かめるための data ディレクトリ
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-tag-remap-'));

const app = express();
app.use(express.json());
// crud が requireScope を触らなくても、本番と同じ形で認証コンテキストを載せておく
app.use(stubAuth());
app.use('/api', createTagsRouter(db, dataDir));
app.use(errorHandler);

async function cleanup() {
  await db.contentAnnotationTag.deleteMany();
  await db.contentAnnotation.deleteMany();
  await db.contentTagAssignment.deleteMany();
  await db.tagAlias.deleteMany();
  await db.tagRedirect.deleteMany();
  await db.tagRelation.deleteMany();
  await db.content.deleteMany();
  // primaryParent の自己参照があるため、参照を外してから削除する
  await db.tag.updateMany({ data: { primaryParentId: null } });
  await db.tag.deleteMany();
}

beforeEach(cleanup);
afterAll(async () => {
  await cleanup();
  await db.$disconnect();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

const createTag = (title: string) => db.tag.create({ data: { title } });

async function createContent(title: string) {
  await db.contentType.upsert({
    where: { id: 'manga' },
    create: { id: 'manga', name: '漫画' },
    update: {}
  });
  return db.content.create({ data: { title, contentTypeId: 'manga' } });
}

const assign = (contentId: number, tagId: number) =>
  db.contentTagAssignment.create({ data: { contentId, tagId } });

const tagIdsOf = async (contentId: number) =>
  (await db.contentTagAssignment.findMany({ where: { contentId }, orderBy: { tagId: 'asc' } })).map(
    (a) => a.tagId
  );

/** タグ画像の実ファイルを置き、その絶対パスを返す */
function writeTagIcon(tagId: number): string {
  const file = path.join(dataDir, 'tags', String(tagId), 'icon-0123456789ab.png');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, 'png');
  return file;
}

/** 省略可能な項目を埋めた op（テスト本体では興味のある項目だけ書く） */
function op(partial: { fromTagId: number; toTagIds: number[]; keepAlias?: boolean }) {
  return { keepAlias: false, ...partial };
}

describe('POST /api/tags/remap/preview', () => {
  it('書き込みを一切行わない（プレビュー後も DB は変わらない）', async () => {
    const from = await createTag('旧');
    const to = await createTag('新');
    const content = await createContent('作品');
    await assign(content.id, from.id);

    const res = await request(app)
      .post('/api/tags/remap/preview')
      .send({ ops: [op({ fromTagId: from.id, toTagIds: [to.id] })] });

    expect(res.status).toBe(200);
    // 元タグも付与も残っている（プレビューは下見に徹する）
    expect(await db.tag.count()).toBe(2);
    expect(await tagIdsOf(content.id)).toEqual([from.id]);
    expect(await db.tagRedirect.count()).toBe(0);
  });

  // ここがずれると下見の意味が無い（見た数と違う結果が起きる）ので、
  // 重複あり（既に引き継ぎ先が付いている作品）を混ぜて突き合わせる
  it('プレビューの件数と実行結果が一致する', async () => {
    const from = await createTag('旧');
    const to = await createTag('新');
    const only = await createContent('元タグだけ');
    const both = await createContent('両方付いている');
    await assign(only.id, from.id);
    await assign(both.id, from.id);
    await assign(both.id, to.id);

    const body = { ops: [op({ fromTagId: from.id, toTagIds: [to.id] })] };
    const preview = await request(app).post('/api/tags/remap/preview').send(body);
    const applied = await request(app).post('/api/tags/remap').send(body);

    expect(preview.status).toBe(200);
    expect(applied.status).toBe(200);
    expect(preview.body.totalMoved).toBe(applied.body.totalMoved);
    expect(preview.body.totalMerged).toBe(applied.body.totalMerged);
    // 「作品が消えた」と誤解させないため moved と merged を別々に見せる契約
    expect(preview.body.totalMoved).toBe(1);
    expect(preview.body.totalMerged).toBe(1);
  });

  it('存在しないタグはプレビューでも 404（検証は実行と同じものを通る）', async () => {
    const to = await createTag('新');

    const res = await request(app)
      .post('/api/tags/remap/preview')
      .send({ ops: [op({ fromTagId: 999999, toTagIds: [to.id] })] });

    expect(res.status).toBe(404);
  });
});

describe('POST /api/tags/remap', () => {
  it('統合（N=1）で付与が引き継ぎ先へ移り、元タグは消える', async () => {
    const from = await createTag('旧');
    const to = await createTag('新');
    const content = await createContent('作品');
    await assign(content.id, from.id);

    const res = await request(app)
      .post('/api/tags/remap')
      .send({ ops: [op({ fromTagId: from.id, toTagIds: [to.id] })] });

    expect(res.status).toBe(200);
    expect(res.body.totalMoved).toBe(1);
    expect(res.body.totalMerged).toBe(0);
    expect(await tagIdsOf(content.id)).toEqual([to.id]);
    expect(await db.tag.findUnique({ where: { id: from.id } })).toBeNull();
    // 保存済みフィルタが旧 id で絞れるようリダイレクトが残る
    expect(await db.tagRedirect.findMany({ where: { fromTagId: from.id } })).toEqual([
      { fromTagId: from.id, fromTitle: '旧', toTagId: to.id }
    ]);
  });

  it('統合元のタグ画像は掃除され、統合先の画像は残る', async () => {
    const from = await createTag('旧');
    const to = await createTag('新');
    const fromIcon = writeTagIcon(from.id);
    const toIcon = writeTagIcon(to.id);

    const res = await request(app)
      .post('/api/tags/remap')
      .send({ ops: [op({ fromTagId: from.id, toTagIds: [to.id] })] });

    expect(res.status).toBe(200);
    expect(fs.existsSync(fromIcon)).toBe(false);
    expect(fs.existsSync(path.dirname(fromIcon))).toBe(false);
    expect(fs.existsSync(toIcon)).toBe(true);
  });

  it('分割（N=2）で両方の引き継ぎ先へ複製される', async () => {
    const from = await createTag('佐藤太郎(制服)');
    const person = await createTag('佐藤太郎');
    const outfit = await createTag('制服');
    const content = await createContent('作品');
    await assign(content.id, from.id);

    const res = await request(app)
      .post('/api/tags/remap')
      .send({ ops: [op({ fromTagId: from.id, toTagIds: [person.id, outfit.id] })] });

    expect(res.status).toBe(200);
    expect(await tagIdsOf(content.id)).toEqual([person.id, outfit.id].sort((a, b) => a - b));
    expect(res.body.totalMoved).toBe(2);
  });

  // 畳まないと「B が先に消えて A→B が 404」になるか、適用順で結果が変わる
  it('リクエスト内の連鎖を畳む（A→B と B→C を同時に送ると A の付与は C へ）', async () => {
    const a = await createTag('A');
    const b = await createTag('B');
    const c = await createTag('C');
    const contentA = await createContent('Aが付いた作品');
    const contentB = await createContent('Bが付いた作品');
    await assign(contentA.id, a.id);
    await assign(contentB.id, b.id);

    const res = await request(app)
      .post('/api/tags/remap')
      .send({
        ops: [op({ fromTagId: a.id, toTagIds: [b.id] }), op({ fromTagId: b.id, toTagIds: [c.id] })]
      });

    expect(res.status).toBe(200);
    expect(await tagIdsOf(contentA.id)).toEqual([c.id]);
    expect(await tagIdsOf(contentB.id)).toEqual([c.id]);
    expect((await db.tag.findMany({ select: { id: true } })).map((t) => t.id)).toEqual([c.id]);
    // 消えた A を引くと（多段で辿らずに）C へ届く
    const redirects = await db.tagRedirect.findMany({ orderBy: { fromTagId: 'asc' } });
    expect(redirects.map((r) => [r.fromTagId, r.toTagId])).toEqual([
      [a.id, c.id],
      [b.id, c.id]
    ]);
  });

  it('keepAlias で元タグ名が引き継ぎ先の別名として残る', async () => {
    const from = await createTag('やまだ');
    const to = await createTag('山田');

    const res = await request(app)
      .post('/api/tags/remap')
      .send({ ops: [{ fromTagId: from.id, toTagIds: [to.id], keepAlias: true }] });

    expect(res.status).toBe(200);
    const tags = await request(app).get('/api/tags');
    const merged = tags.body.find((t: { name: string }) => t.name === '山田');
    expect(merged.aliases).toEqual(['やまだ']);
  });

  // R18 でないタグへ寄せると、旧名（TagRedirect）・別名・付与が R18 を見られない人にも見えてしまう
  describe('成人向け（R18）のタグ', () => {
    const createAdultTag = (title: string) => db.tag.create({ data: { title, adult: true } });

    it('R18 のタグを R18 でないタグへ統合すると 400 で、何も変わらない', async () => {
      const from = await createAdultTag('旧R18');
      const to = await createTag('全年齢');

      const body = { ops: [op({ fromTagId: from.id, toTagIds: [to.id] })] };
      const preview = await request(app).post('/api/tags/remap/preview').send(body);
      const applied = await request(app).post('/api/tags/remap').send(body);

      // 下見でも同じ検証を通る（「下見は通ったのに実行で弾かれる」を作らない）
      expect(preview.status).toBe(400);
      expect(applied.status).toBe(400);
      expect(applied.body.error).toBe(
        'R18 のタグ「旧R18」は、R18 でないタグ「全年齢」へ統合・分割できません'
      );
      expect(await db.tag.count()).toBe(2);
      expect(await db.tagRedirect.count()).toBe(0);
    });

    it('分割では引き継ぎ先の 1 つでも R18 でなければ 400', async () => {
      const from = await createAdultTag('旧R18');
      const adultTo = await createAdultTag('R18先');
      const plainTo = await createTag('全年齢');

      const res = await request(app)
        .post('/api/tags/remap')
        .send({ ops: [op({ fromTagId: from.id, toTagIds: [adultTo.id, plainTo.id] })] });

      expect(res.status).toBe(400);
      expect(await db.tag.count()).toBe(3);
    });

    it('R18 → R18 と、R18 でない → R18 は統合できる', async () => {
      const adultFrom = await createAdultTag('旧R18');
      const plainFrom = await createTag('旧全年齢');
      const adultTo = await createAdultTag('R18先');

      const res = await request(app)
        .post('/api/tags/remap')
        .send({
          ops: [
            op({ fromTagId: adultFrom.id, toTagIds: [adultTo.id] }),
            op({ fromTagId: plainFrom.id, toTagIds: [adultTo.id] })
          ]
        });

      expect(res.status).toBe(200);
      expect(await db.tag.count()).toBe(1);
    });

    // 判定は畳んだ後の最終的な引き継ぎ先で行う。途中の B が R18 でなくても行き先の C は R18
    it('連鎖の途中が R18 でなくても、最終的な引き継ぎ先が R18 なら通る', async () => {
      const a = await createAdultTag('A');
      const b = await createTag('B');
      const c = await createAdultTag('C');

      const res = await request(app)
        .post('/api/tags/remap')
        .send({
          ops: [
            op({ fromTagId: a.id, toTagIds: [b.id] }),
            op({ fromTagId: b.id, toTagIds: [c.id] })
          ]
        });

      expect(res.status).toBe(200);
      expect((await db.tag.findMany({ select: { id: true } })).map((t) => t.id)).toEqual([c.id]);
    });
  });

  it('引き継ぎ先が循環していると 409（適用前に弾く）', async () => {
    const a = await createTag('A');
    const b = await createTag('B');

    const res = await request(app)
      .post('/api/tags/remap')
      .send({
        ops: [op({ fromTagId: a.id, toTagIds: [b.id] }), op({ fromTagId: b.id, toTagIds: [a.id] })]
      });

    expect(res.status).toBe(409);
    expect(await db.tag.count()).toBe(2);
  });

  it('存在しないタグは 404', async () => {
    const to = await createTag('新');

    const res = await request(app)
      .post('/api/tags/remap')
      .send({ ops: [op({ fromTagId: to.id, toTagIds: [999999] })] });

    expect(res.status).toBe(404);
    expect(await db.tag.count()).toBe(1);
  });

  it('元タグ自身を引き継ぎ先にすると 400（自己参照の redirect を作らない）', async () => {
    const tag = await createTag('自分');

    const res = await request(app)
      .post('/api/tags/remap')
      .send({ ops: [op({ fromTagId: tag.id, toTagIds: [tag.id] })] });

    expect(res.status).toBe(400);
    expect(await db.tag.count()).toBe(1);
  });

  it('ops が空だと 400', async () => {
    const res = await request(app).post('/api/tags/remap').send({ ops: [] });
    expect(res.status).toBe(400);
  });

  // 効かないフラグ（dryRun）を黙って受け取ると、書き込みのつもりが無い呼び出しが実行される
  it('未知のキーを含む入力は 400', async () => {
    const from = await createTag('旧');
    const to = await createTag('新');

    const res = await request(app)
      .post('/api/tags/remap')
      .send({ ops: [{ fromTagId: from.id, toTagIds: [to.id] }], dryRun: true });

    expect(res.status).toBe(400);
    expect(await db.tag.count()).toBe(2);
  });
});

/**
 * 途中で失敗させるためのラッパ。検証は全て tx より前で終わるので、
 * op が**自然に**失敗する入力は作れない。DB（外部依存）の境界で失敗を注入する。
 */
function txFailingOnSecondTagDelete(
  tx: Prisma.TransactionClient,
  state: { deletes: number }
): Prisma.TransactionClient {
  return new Proxy(tx, {
    get(target, prop) {
      const value = Reflect.get(target, prop) as unknown;
      if (typeof value !== 'function') return value;
      if (prop !== '$executeRaw') return value.bind(target);
      return (strings: TemplateStringsArray, ...values: unknown[]) => {
        // 2件目の元タグ削除 = 1件目の op は完全に適用済みのタイミング
        if (strings.raw.join(' ').includes('DELETE FROM tags WHERE id')) {
          state.deletes++;
          if (state.deletes === 2) return Promise.reject(new Error('injected failure'));
        }
        return (value as (...a: unknown[]) => Promise<number>).apply(target, [strings, ...values]);
      };
    }
  });
}

function dbFailingMidBatch(real: PrismaClient): PrismaClient {
  // カウンタは tx をまたいで持つ。op ごとに tx を張る実装（= バッチ境界が無い実装）でも
  // 2件目で失敗し、1件目がコミット済みで残ることを検出できるようにする
  const state = { deletes: 0 };
  return new Proxy(real, {
    get(target, prop) {
      const value = Reflect.get(target, prop) as unknown;
      if (typeof value !== 'function') return value;
      if (prop !== '$transaction') return value.bind(target);
      const runTx = value as (
        fn: (tx: Prisma.TransactionClient) => Promise<unknown>,
        opts?: unknown
      ) => Promise<unknown>;
      return (fn: (tx: Prisma.TransactionClient) => Promise<unknown>, opts?: unknown) =>
        runTx.call(target, (tx) => fn(txFailingOnSecondTagDelete(tx, state)), opts);
    }
  });
}

describe('POST /api/tags/remap（トランザクション境界）', () => {
  const failingApp = express();
  failingApp.use(express.json());
  failingApp.use(stubAuth());
  failingApp.use('/api', createTagsRemapRouter(dbFailingMidBatch(db), dataDir));
  failingApp.use(errorHandler);

  // undo が無い仕様なので「一部だけ統合済み」を残してはいけない
  it('1つの op が失敗したらバッチ全体が巻き戻る', async () => {
    const a = await createTag('A');
    const b = await createTag('B');
    const x = await createTag('X');
    const y = await createTag('Y');
    const contentA = await createContent('Aの作品');
    const contentX = await createContent('Xの作品');
    await assign(contentA.id, a.id);
    await assign(contentX.id, x.id);

    const res = await request(failingApp)
      .post('/api/tags/remap')
      .send({
        ops: [op({ fromTagId: a.id, toTagIds: [b.id] }), op({ fromTagId: x.id, toTagIds: [y.id] })]
      });

    expect(res.status).toBe(500);
    // 先に成功していた1件目も含めて、何も適用されていない
    expect(await db.tag.count()).toBe(4);
    expect(await tagIdsOf(contentA.id)).toEqual([a.id]);
    expect(await tagIdsOf(contentX.id)).toEqual([x.id]);
    expect(await db.tagRedirect.count()).toBe(0);
    expect(await db.tagAlias.count()).toBe(0);
  });
});

describe('API スコープ', () => {
  // 総称ルール（`/tags/\d+`）にマッチしないため、専用ルールが無いと fail-closed で 403 になる
  it('/tags/remap は master:write に割り当てられている', () => {
    expect(requiredScopeFor('POST', '/tags/remap')).toBe('master:write');
    expect(requiredScopeFor('POST', '/tags/remap/preview')).toBe('master:write');
  });
});
