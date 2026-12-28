// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs/promises';
import path from 'path';
import { createDb } from './prismaClient';
import { runMasterDataBootstrap } from './masterDataBootstrap';
import {
  CONTENT_TYPES,
  ARCHIVE_TYPES,
  ARCHIVE_TYPE_ASSIGNMENTS,
  MATURITY_RATINGS,
  CREATOR_TYPES,
  TAG_CATEGORIES
} from '../config/masterData';

// マスタを丸ごと deleteMany するため専用 numbered DB を使う。共有 test.db を消すと
// 他テストが参照している contentType / creatorType ごと巻き込む
const testDbPath = path.resolve(__dirname, '../../prisma/test66.db');
const db = createDb(`file:${testDbPath}`);

const clean = async () => {
  await db.archiveTypeAssignment.deleteMany();
  await db.tagCategory.deleteMany();
  await db.platform.deleteMany();
  await db.creatorType.deleteMany();
  await db.maturityRating.deleteMany();
  await db.archiveType.deleteMany();
  await db.contentType.deleteMany();
};

beforeEach(clean);
afterEach(clean);

describe('runMasterDataBootstrap', () => {
  it('空の DB に必須マスタ6種類を投入する', async () => {
    const seeded = await runMasterDataBootstrap(db);

    expect(seeded).toEqual([
      'contentType',
      'archiveType',
      'archiveTypeAssignment',
      'maturityRating',
      'creatorType',
      'tagCategory'
    ]);
    expect(await db.contentType.count()).toBe(CONTENT_TYPES.length);
    expect(await db.archiveType.count()).toBe(ARCHIVE_TYPES.length);
    expect(await db.archiveTypeAssignment.count()).toBe(ARCHIVE_TYPE_ASSIGNMENTS.length);
    expect(await db.maturityRating.count()).toBe(MATURITY_RATINGS.length);
    expect(await db.creatorType.count()).toBe(CREATOR_TYPES.length);
    expect(await db.tagCategory.count()).toBe(TAG_CATEGORIES.length);
  });

  // Platform は動作に必須ではないため既定値を配らない（ユーザーが自分で登録する）
  it('Platform は投入しない', async () => {
    const seeded = await runMasterDataBootstrap(db);

    expect(seeded).not.toContain('platform');
    expect(await db.platform.count()).toBe(0);
  });

  // 作品追加ページの種別自動判定が依存するため、既定の格納形式が立っている必要がある
  it('既定の格納形式（isDefault）が投入される', async () => {
    await runMasterDataBootstrap(db);

    const mangaDefault = await db.archiveTypeAssignment.findFirst({
      where: { contentTypeId: 'manga', isDefault: true }
    });
    expect(mangaDefault?.archiveTypeId).toBe('cbz');
  });

  it('2回実行しても重複しない（2回目は何も投入しない）', async () => {
    await runMasterDataBootstrap(db);
    const seeded = await runMasterDataBootstrap(db);

    expect(seeded).toEqual([]);
    expect(await db.contentType.count()).toBe(CONTENT_TYPES.length);
  });

  // 毎回 upsert すると改名が戻ってしまう。既存行があるテーブルは触らない
  it('既存行のあるテーブルは書き換えない', async () => {
    await db.tagCategory.create({ data: { name: '自作カテゴリ' } });

    const seeded = await runMasterDataBootstrap(db);

    expect(seeded).not.toContain('tagCategory');
    const categories = await db.tagCategory.findMany();
    expect(categories).toHaveLength(1);
    expect(categories[0].name).toBe('自作カテゴリ');
  });

  // ユーザーが使わない行を消したのに再起動で復活する、を防ぐ
  it('ユーザーが削除した行を復活させない', async () => {
    await db.creatorType.create({ data: { id: 'author', name: '作者' } });

    await runMasterDataBootstrap(db);

    const creatorTypes = await db.creatorType.findMany();
    expect(creatorTypes).toHaveLength(1);
    expect(creatorTypes[0].id).toBe('author');
  });

  it('一部のテーブルだけ空なら、そのテーブルだけ投入する', async () => {
    await db.maturityRating.create({ data: { id: 'all', name: '全年齢' } });

    const seeded = await runMasterDataBootstrap(db);

    expect(seeded).not.toContain('maturityRating');
    expect(seeded).toContain('creatorType');
    expect(await db.maturityRating.count()).toBe(1);
    expect(await db.creatorType.count()).toBe(CREATOR_TYPES.length);
  });

  // 「種別は入っているが対応表だけ空」の DB へ定義をそのまま流すと FK 違反で
  // 起動ごと落ちる。実在する id に絞って入れることを固定する
  it('参照先が欠けている対応表は落とさずに実在分だけ投入する', async () => {
    await db.contentType.create({ data: { id: 'manga', name: '漫画' } });
    await db.archiveType.create({ data: { id: 'cbz', name: 'Comic Book Zip' } });

    const seeded = await runMasterDataBootstrap(db);

    expect(seeded).toContain('archiveTypeAssignment');
    const rows = await db.archiveTypeAssignment.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      contentTypeId: 'manga',
      archiveTypeId: 'cbz',
      isDefault: true
    });
  });

  it('参照先が1つも無ければ対応表は投入しない', async () => {
    await db.contentType.create({ data: { id: 'custom', name: '独自種別' } });

    const seeded = await runMasterDataBootstrap(db);

    expect(seeded).not.toContain('archiveTypeAssignment');
    expect(await db.archiveTypeAssignment.count()).toBe(0);
  });
});

// psd / clip を既存インストールへ配るマイグレーション。空の DB（新規インストールの
// migrate deploy 直後）へ素の INSERT を流すと archive_types が空でなくなり、起動時の
// ブートストラップが他の全形式の投入を飛ばしてしまう。既存 DB にだけ入ることを固定する
describe('マイグレーション add_archive_types_psd_clip', () => {
  const migrationPath = path.resolve(
    __dirname,
    '../../prisma/migrations/20260927162016_add_archive_types_psd_clip/migration.sql'
  );

  const runMigration = async () => {
    const sql = await fs.readFile(migrationPath, 'utf8');
    const statements = sql
      .split(';')
      .map((s) => s.replace(/^\s*--.*$/gm, '').trim())
      .filter((s) => s.length > 0);
    for (const statement of statements) {
      await db.$executeRawUnsafe(statement);
    }
  };

  const removePsdClip = async () => {
    await db.archiveTypeAssignment.deleteMany({
      where: { archiveTypeId: { in: ['psd', 'clip'] } }
    });
    await db.archiveType.deleteMany({ where: { id: { in: ['psd', 'clip'] } } });
  };

  it('空の DB では何も入れず、その後のブートストラップが全形式を投入できる', async () => {
    await runMigration();

    expect(await db.archiveType.count()).toBe(0);
    expect(await db.archiveTypeAssignment.count()).toBe(0);

    await runMasterDataBootstrap(db);
    expect(await db.archiveType.count()).toBe(ARCHIVE_TYPES.length);
    expect(await db.archiveType.findUnique({ where: { id: 'psd' } })).not.toBeNull();
  });

  it('psd / clip の無い既存マスタへ、2 形式と image への既定割当を足す', async () => {
    await runMasterDataBootstrap(db);
    await removePsdClip();

    await runMigration();

    const ids = (await db.archiveType.findMany({ where: { id: { in: ['psd', 'clip'] } } })).map(
      (r) => r.id
    );
    expect(ids.sort()).toEqual(['clip', 'psd']);
    const assignments = await db.archiveTypeAssignment.findMany({
      where: { archiveTypeId: { in: ['psd', 'clip'] } }
    });
    expect(assignments).toHaveLength(2);
    expect(assignments.every((a) => a.contentTypeId === 'image' && a.isDefault)).toBe(true);
  });

  it('image 種別が無い既存 DB では対応表を入れない（FK 違反で落とさない）', async () => {
    await db.archiveType.create({ data: { id: 'cbz', name: 'Comic Book Zip' } });

    await runMigration();

    expect(await db.archiveType.findUnique({ where: { id: 'psd' } })).not.toBeNull();
    expect(await db.archiveTypeAssignment.count()).toBe(0);
  });

  it('2 回流しても重複しない', async () => {
    await runMasterDataBootstrap(db);
    await removePsdClip();

    await runMigration();
    await runMigration();

    expect(await db.archiveType.count()).toBe(ARCHIVE_TYPES.length);
    expect(await db.archiveTypeAssignment.count()).toBe(ARCHIVE_TYPE_ASSIGNMENTS.length);
  });
});

// 作品形式「記事」を既存インストールへ配るマイグレーション。空の DB へ素の INSERT を流すと
// content_types が空でなくなり、起動時のブートストラップが全件投入を飛ばしてしまう
describe('マイグレーション add_content_type_article', () => {
  const migrationDir = path.resolve(__dirname, '../../prisma/migrations');

  const runMigration = async () => {
    const dirs = (await fs.readdir(migrationDir)).filter((d) =>
      d.endsWith('_add_content_type_article')
    );
    expect(dirs).toHaveLength(1);
    const sql = await fs.readFile(path.join(migrationDir, dirs[0], 'migration.sql'), 'utf8');
    const statements = sql
      .split(';')
      .map((s) => s.replace(/^\s*--.*$/gm, '').trim())
      .filter((s) => s.length > 0);
    for (const statement of statements) {
      await db.$executeRawUnsafe(statement);
    }
  };

  it('空の DB では何も入れず、その後のブートストラップが全件を投入できる', async () => {
    await runMigration();
    expect(await db.contentType.count()).toBe(0);

    await runMasterDataBootstrap(db);
    expect(await db.contentType.count()).toBe(CONTENT_TYPES.length);
    expect(await db.contentType.findUnique({ where: { id: 'article' } })).toMatchObject({
      name: '記事'
    });
  });

  it('article の無い既存マスタへ article を足す', async () => {
    await runMasterDataBootstrap(db);
    await db.contentType.delete({ where: { id: 'article' } });

    await runMigration();

    expect(await db.contentType.findUnique({ where: { id: 'article' } })).toMatchObject({
      name: '記事'
    });
  });

  it('2 回流しても重複しない', async () => {
    await runMasterDataBootstrap(db);
    await db.contentType.delete({ where: { id: 'article' } });

    await runMigration();
    await runMigration();

    expect(await db.contentType.count()).toBe(CONTENT_TYPES.length);
  });
});

// ドロップ時の作品形式の自動選択のため既定の印を見直したマイグレーション。起動時の投入は表が空の
// ときだけなので、既存インストールはこれで masterData.ts と同じ既定へ追いつく必要がある
describe('マイグレーション archive_type_default_for_drop', () => {
  const migrationDir = path.resolve(__dirname, '../../prisma/migrations');

  const runMigration = async () => {
    const dirs = (await fs.readdir(migrationDir)).filter((d) =>
      d.endsWith('_archive_type_default_for_drop')
    );
    expect(dirs).toHaveLength(1);
    const sql = await fs.readFile(path.join(migrationDir, dirs[0], 'migration.sql'), 'utf8');
    const statements = sql
      .split(';')
      .map((s) => s.replace(/^\s*--.*$/gm, '').trim())
      .filter((s) => s.length > 0);
    for (const statement of statements) {
      await db.$executeRawUnsafe(statement);
    }
  };

  /** 見直し前の既定（mp4 / mp3 以外の動画・音声、txt、pdf に既定なし・zip はゲーム・mp3 は音楽にも） */
  const restoreOldDefaults = async () => {
    await db.archiveTypeAssignment.updateMany({
      where: {
        OR: [
          { contentTypeId: 'video', archiveTypeId: { not: 'mp4' } },
          { contentTypeId: 'voice', archiveTypeId: { not: 'mp3' } },
          { contentTypeId: 'novel', archiveTypeId: 'txt' },
          { contentTypeId: 'manga', archiveTypeId: 'pdf' }
        ]
      },
      data: { isDefault: false }
    });
    await db.archiveTypeAssignment.updateMany({
      where: {
        OR: [
          { contentTypeId: 'game', archiveTypeId: 'zip' },
          { contentTypeId: 'audio', archiveTypeId: 'mp3' }
        ]
      },
      data: { isDefault: true }
    });
  };

  const defaultKeys = async () =>
    (await db.archiveTypeAssignment.findMany({ where: { isDefault: true } }))
      .map((a) => `${a.contentTypeId}:${a.archiveTypeId}`)
      .sort();

  it('見直し前の既定の DB を masterData.ts と同じ既定へ揃える', async () => {
    await runMasterDataBootstrap(db);
    await restoreOldDefaults();

    await runMigration();

    const expected = ARCHIVE_TYPE_ASSIGNMENTS.filter(([, , d]) => d)
      .map(([c, a]) => `${c}:${a}`)
      .sort();
    expect(await defaultKeys()).toEqual(expected);
  });

  it('空の DB では何も入れない（ブートストラップの投入を妨げない）', async () => {
    await runMigration();
    expect(await db.archiveTypeAssignment.count()).toBe(0);
  });
});
