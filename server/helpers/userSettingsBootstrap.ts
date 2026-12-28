import fs from 'fs';
import path from 'path';
import type { PrismaClient } from './prismaClient';
import { logger } from './logger';
import { userViewerSettingsSchema, userViewsSchema } from './userSettings/schema';

const MOD = 'userSettingsBootstrap';
const SETTINGS_FILE = 'settings.json';
const V14_BACKUP = 'settings.json.v14.bak';

/**
 * 呼び出し側（server/index.ts）が「settings.json をマテリアライズしてよいか」を
 * 判断するための結果。`deferred` のときだけマテリアライズを見送る必要がある。
 */
export type UserSettingsBootstrapResult =
  /** 移送した */
  | 'migrated'
  /** 移送するものが無い（ファイル無し / 既に移送済み / viewer・views を持たない） */
  | 'skipped'
  /** 移送元はあるが admin が居ないので保留した（初回セットアップ前） */
  | 'deferred';

/**
 * settings.json の viewer / views を初代 admin の UserSetting へ移送する。
 *
 * 順序が本質: **appSettings のマテリアライズより前**に呼ぶこと。
 * v15 のマイグレーションは viewer/views を削除するため、先にファイルを書き戻すと
 * 移送元のデータが消える（server/index.ts の起動 IIFE で直列化している）。
 *
 * さらに `deferred` を返したときは**マテリアライズ自体を見送る**必要がある。
 * 初回セットアップがワンタイムトークン方式になり、起動時点では admin が居ない
 * 状態が正常系になったため、ここで素通しするとバックアップ（.v14.bak はこの関数が
 * 作る）が無いまま viewer/views を削ったファイルが書き戻され、復旧不能になる。
 *
 * 冪等: 既に UserSetting がある / .bak が既にある場合はスキップする。
 * 段階3 には down migration が無いため、この .bak が唯一の巻き戻し材料になる。
 */
export async function runUserSettingsBootstrap(
  db: PrismaClient,
  dataDir: string
): Promise<UserSettingsBootstrapResult> {
  const file = path.join(dataDir, SETTINGS_FILE);
  const backup = path.join(dataDir, V14_BACKUP);

  if (!fs.existsSync(file)) return 'skipped';

  // 既に移送済みなら何もしない（.bak の存在で判定する）
  if (fs.existsSync(backup)) return 'skipped';

  let raw: unknown;
  try {
    // appSettingsSchema を通さず **生 JSON として読む**。
    // v15 スキーマで parse すると viewer/views が落ちてしまう
    raw = JSON.parse(await fs.promises.readFile(file, 'utf8'));
  } catch (e) {
    logger.warn(MOD, 'settings_json_unreadable_skip_migration', { error: String(e) });
    return 'skipped';
  }
  if (!raw || typeof raw !== 'object') return 'skipped';

  const obj = raw as Record<string, unknown>;
  const hasViewer = obj.viewer !== undefined;
  const hasViews = obj.views !== undefined;
  if (!hasViewer && !hasViews) return 'skipped';

  const owner = await db.user.findFirst({
    where: { role: 'admin' },
    orderBy: { createdAt: 'asc' }
  });
  if (!owner) {
    logger.warn(MOD, 'no_admin_user_defer_migration');
    return 'deferred';
  }

  // 移送前のスナップショットを必ず残す（巻き戻しの唯一の手段）
  await fs.promises.copyFile(file, backup);

  const moved: string[] = [];
  if (hasViewer) {
    const parsed = userViewerSettingsSchema.safeParse(obj.viewer);
    if (parsed.success) {
      await upsert(db, owner.id, 'viewer', parsed.data);
      moved.push('viewer');
    } else {
      logger.warn(MOD, 'viewer_invalid_skip', { error: String(parsed.error) });
    }
  }
  if (hasViews) {
    const parsed = userViewsSchema.safeParse(obj.views);
    if (parsed.success) {
      await upsert(db, owner.id, 'views', parsed.data);
      moved.push('views');
    } else {
      logger.warn(MOD, 'views_invalid_skip', { error: String(parsed.error) });
    }
  }

  logger.info(MOD, 'migrated_to_user_settings', { username: owner.username, keys: moved });
  return 'migrated';
}

async function upsert(
  db: PrismaClient,
  userId: string,
  key: string,
  value: unknown
): Promise<void> {
  const json = JSON.stringify(value);
  // 既に個人設定がある場合は上書きしない（2回目以降の実行や手動設定を尊重する）
  const existing = await db.userSetting.findUnique({ where: { userId_key: { userId, key } } });
  if (existing) return;
  await db.userSetting.create({ data: { userId, key, value: json } });
}
