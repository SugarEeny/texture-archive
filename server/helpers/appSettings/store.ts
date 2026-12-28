import fs from 'fs';
import path from 'path';
import { appSettingsSchema, type AppSettings } from './schema';
import { defaultAppSettings } from './defaults';
import { migrate, renameLegacyNames } from './migrations';

/** 設定ファイル名。エクスポート等がパスを組み立てるので単一の出所にする */
export const SETTINGS_FILE_NAME = 'settings.json';
const FILE = SETTINGS_FILE_NAME;
const TMP = 'settings.json.tmp';
const BAK = 'settings.json.bak';

export async function readAppSettings(dataDir: string): Promise<AppSettings> {
  const file = path.join(dataDir, FILE);
  if (!fs.existsSync(file)) return defaultAppSettings;
  const raw = await fs.promises.readFile(file, 'utf8');
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return recover(dataDir, raw);
  }
  const ok = appSettingsSchema.safeParse(parsed);
  if (ok.success) return renameLegacyNames(ok.data);
  const migrated = migrate(parsed);
  if (migrated) return migrated;
  return recover(dataDir, raw);
}

export async function writeAppSettings(dataDir: string, value: AppSettings): Promise<void> {
  // schema.parse の同期 throw は async 関数のため rejection になる（呼び出し側 try/catch 挙動は不変）
  const validated = appSettingsSchema.parse(value);
  await fs.promises.mkdir(dataDir, { recursive: true });
  const tmp = path.join(dataDir, TMP);
  const file = path.join(dataDir, FILE);
  // tmp 書き込み → rename のアトミック書き込みを維持
  await fs.promises.writeFile(tmp, JSON.stringify(validated, null, 2), 'utf8');
  await fs.promises.rename(tmp, file);
}

async function recover(dataDir: string, raw: string): Promise<AppSettings> {
  try {
    await fs.promises.writeFile(path.join(dataDir, BAK), raw, 'utf8');
  } catch {
    // best-effort
  }
  return defaultAppSettings;
}
