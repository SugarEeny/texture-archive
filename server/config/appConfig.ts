import path from 'path';

// Base data directory - can be changed to support custom locations
// Default to ./data in the project root
const DATA_DIR = process.env.DATA_DIR || path.join(process.cwd(), 'data');

// NAS などの既存ファイルの置き場所（取り込みの移行元）。コンテナでは読み取り専用でつなぐ。
// フォルダが無ければ「フォルダから取り込む」機能は使えないと表示するだけで、起動には影響しない
const IMPORT_DIR = process.env.IMPORT_DIR || '/import';

// Database path
// Handle file: prefix if present in DATABASE_URL
// Prisma resolves relative file: paths from the prisma/ directory (schema file location)
const dbUrl = process.env.DATABASE_URL || `file:./dev.db`;
const rawDbPath = dbUrl.replace(/^file:/, '');
const DATABASE_PATH = rawDbPath.startsWith('/')
  ? rawDbPath
  : path.resolve(path.join(process.cwd(), 'prisma'), rawDbPath);

export interface AppConfig {
  dataDir: string;
  importDir: string;
  databasePath: string;
}

// Default configuration
const config: AppConfig = {
  dataDir: DATA_DIR,
  importDir: IMPORT_DIR,
  databasePath: DATABASE_PATH
};

/**
 * Get the current application configuration.
 * In the future, this can be extended to:
 * - Load from a config file (e.g., ~/.texture-archive/config.json)
 * - Load from environment variables
 * - Allow runtime updates via settings UI
 */
export function getConfig(): AppConfig {
  return config;
}

/**
 * Update configuration at runtime (for future use).
 * This can be called when user changes settings.
 */
export function updateConfig(updates: Partial<AppConfig>): void {
  Object.assign(config, updates);
}

export default config;
