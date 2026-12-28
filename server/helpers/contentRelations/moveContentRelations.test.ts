// @vitest-environment node
/**
 * 本体の入れ替え・重複統合での関連付けの引き継ぎ。
 * contents を無条件 deleteMany するため専用 numbered DB（test282）を使う。
 */
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as fs from 'fs';
import os from 'os';
import path from 'path';
import { createTestDb } from '../../test/createTestApp';
import { ensureTestUser } from '../../test/stubAuth';
import { applyMerge } from '../duplicates/applyMerge';
import { previewMerge } from '../duplicates/previewMerge';
import { applyPromote } from '../contents/promote/applyPromote';
import { moveContentRelations } from './moveContentRelations';
import { externalPairKey, toOwnedColumns } from './relationPair';
import type { RelationRole } from './roles';

const db = createTestDb('test282.db');
let dataDir: string;

async function make(title: string, over: Record<string, unknown> = {}): Promise<number> {
  const rel = `contents/other/${title}`;
  const c = await db.content.create({
    data: { title, contentTypeId: 'manga', path: rel, ...over }
  });
  fs.mkdirSync(path.join(dataDir, rel), { recursive: true });
  return c.id;
}

const relate = (selfId: number, partnerId: number, role: RelationRole, note?: string) =>
  db.contentRelation.create({ data: { ...toOwnedColumns(selfId, partnerId, role), note } });

const external = (selfId: number, url: string, role: RelationRole, note?: string) =>
  db.contentRelation.create({
    data: {
      contentId: selfId,
      role,
      note,
      externalTitle: url,
      externalUrl: `https://${url}`,
      pairKey: externalPairKey(selfId, url)
    }
  });

const rows = () =>
  db.contentRelation.findMany({
    orderBy: { id: 'asc' },
    select: {
      contentId: true,
      partnerContentId: true,
      role: true,
      pairKey: true,
      note: true
    }
  });

const move = (from: number, to: number) =>
  db.$transaction((tx) => moveContentRelations(tx, from, to));

beforeEach(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-relation-move-'));
  await ensureTestUser(db);
  await db.content.deleteMany({ where: { parentContentId: { not: null } } });
  await db.content.deleteMany();
  await db.contentType.upsert({
    where: { id: 'manga' },
    create: { id: 'manga', name: '漫画' },
    update: {}
  });
});
afterEach(() => fs.rmSync(dataDir, { recursive: true, force: true }));
afterAll(async () => {
  await db.content.deleteMany({ where: { parentContentId: { not: null } } });
  await db.content.deleteMany();
  await db.$disconnect();
});

describe('moveContentRelations', () => {
  it('両側の向きと、所持・未所持の鍵を組み直す', async () => {
    // 付け替え先の id を相手より大きくして、向きの定まらない「関連」が入れ替わるのを見る
    const from = await make('from');
    const partner = await make('partner');
    const second = await make('second');
    const to = await make('to');
    await relate(from, partner, 'related', 'n');
    await relate(from, second, 'prequel');
    await external(from, 'example.com/x', 'sequel');

    await move(from, to);

    expect(await rows()).toEqual([
      {
        contentId: partner,
        partnerContentId: to,
        role: 'related',
        pairKey: `c:${partner}:${to}`,
        note: 'n'
      },
      {
        contentId: second,
        partnerContentId: to,
        role: 'sequel',
        pairKey: `c:${second}:${to}`,
        note: null
      },
      {
        contentId: to,
        partnerContentId: null,
        role: 'sequel',
        pairKey: `u:${to}:example.com/x`,
        note: null
      }
    ]);
  });

  it('自分自身になる行と、移し先に同じ組がある行は捨てる（移し先を残す）', async () => {
    const from = await make('from');
    const to = await make('to');
    const partner = await make('partner');
    await relate(from, to, 'related');
    await relate(from, partner, 'related', '消える');
    await relate(to, partner, 'illustration', '残る');
    await external(from, 'example.com/x', 'full', '消える');
    await external(to, 'example.com/x', 'trial', '残る');

    await move(from, to);

    expect(await rows()).toMatchObject([
      { contentId: to, partnerContentId: partner, role: 'illustration', note: '残る' },
      { contentId: to, role: 'trial', note: '残る' }
    ]);
    expect(await rows()).toHaveLength(2);
  });

  it('同じ作品への付け替えは何もしない', async () => {
    const a = await make('a');
    const b = await make('b');
    await relate(a, b, 'related');
    const before = await rows();
    await move(a, a);
    expect(await rows()).toEqual(before);
  });
});

describe('重複統合', () => {
  it('消える側の関連を、削除より前に残す側の本体へ移す（残す側がバリアントでも）', async () => {
    const keepMain = await make('keepMain');
    const keep = await make('keep', { parentContentId: keepMain });
    const drop = await make('drop');
    const partner = await make('partner');
    await relate(drop, partner, 'sequel');
    await external(drop, 'example.com/x', 'full');

    expect((await previewMerge(db, { keepId: keep, dropId: drop })).counts.relations).toBe(2);
    await applyMerge(db, dataDir, { keepId: keep, dropId: drop, adopt: {} });

    expect(await rows()).toMatchObject([
      { contentId: keepMain, partnerContentId: partner, role: 'sequel' },
      { contentId: keepMain, partnerContentId: null, pairKey: `u:${keepMain}:example.com/x` }
    ]);
  });

  it('残す側との関連は消える', async () => {
    const keep = await make('keep');
    const drop = await make('drop');
    await relate(keep, drop, 'related');
    await applyMerge(db, dataDir, { keepId: keep, dropId: drop, adopt: {} });
    expect(await rows()).toEqual([]);
  });
});

describe('本体の入れ替え', () => {
  it('旧本体の関連を新本体へ移す', async () => {
    const main = await make('main');
    const variant = await make('variant', { parentContentId: main });
    const partner = await make('partner');
    await relate(partner, main, 'sequel');
    await external(main, 'example.com/x', 'full');

    await applyPromote(db, dataDir, variant);

    expect(await rows()).toMatchObject([
      { contentId: partner, partnerContentId: variant, role: 'sequel' },
      { contentId: variant, partnerContentId: null, pairKey: `u:${variant}:example.com/x` }
    ]);
  });
});
