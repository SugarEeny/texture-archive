import path from 'path';
import fs from 'fs';
import { ICON_PREFIX } from '../entityIcon';
import { BANNER_PREFIX, CREATOR_COVER_KIND } from '../entityBanner';
import type { PrismaClient } from '../prismaClient';
import { removeIfEmpty } from '../storage';
import { logger } from '../logger';

/** iconPath を持つマスタの種別（data 直下のフォルダ名） */
export type EntityIconKind = 'publishers' | 'creators' | 'platforms';

function countIconRefs(db: PrismaClient, kind: EntityIconKind, iconPath: string): Promise<number> {
  const where = { iconPath };
  if (kind === 'publishers') return db.publisher.count({ where });
  if (kind === 'creators') return db.creator.count({ where });
  return db.platform.count({ where });
}

/** `(ownerId, released) => Promise<void>`。投げない */
export type EntityImageCleanup = (
  ownerId: number,
  released: readonly (string | null)[]
) => Promise<void>;

/**
 * ルートから呼ぶ形にした `cleanupEntityIcons`。参照の確認はその種別の行の iconPath で行う。
 */
export function createEntityIconCleanup(
  db: PrismaClient,
  dataDir: string,
  kind: EntityIconKind
): EntityImageCleanup {
  return (ownerId, released) =>
    cleanupEntityIcons(dataDir, {
      kind,
      ownerId,
      released,
      isReferenced: async (p) => (await countIconRefs(db, kind, p)) > 0
    });
}

/**
 * クリエイターのカバー（`creator-covers/<id>/banner-*`）の掃除。統合でアイコンと同じく文字列のまま引き継ぐので、
 * 同じ仕組みで消す。参照の確認は Creator.coverPath で行う
 */
export function createCreatorCoverCleanup(db: PrismaClient, dataDir: string): EntityImageCleanup {
  return (ownerId, released) =>
    cleanupEntityIcons(dataDir, {
      kind: CREATOR_COVER_KIND,
      prefix: BANNER_PREFIX,
      ownerId,
      released,
      isReferenced: async (p) => (await db.creator.count({ where: { coverPath: p } })) > 0
    });
}

export interface CleanupEntityIconsInput {
  /** data ディレクトリ直下の種別フォルダ名（`publishers` / `creators` / `platforms` / `creator-covers`） */
  kind: string;
  /** 対象にするファイル名の頭。既定はアイコン（`icon`）。カバーは `banner` */
  prefix?: string;
  /** 掃除するディレクトリ `<kind>/<ownerId>/` の持ち主 */
  ownerId: number;
  /** 手放した iconPath（削除した行の値・差し替える前の値など）。別の id のディレクトリを指していてもよい */
  released: readonly (string | null)[];
  /** まだどこかの行が参照しているか。DB を確定させた後の状態で答える */
  isReferenced: (iconPath: string) => Promise<boolean>;
}

/**
 * 使われなくなったエンティティのアイコンを消す。DB を確定させた後に呼ぶ想定で、失敗しても投げない（警告ログのみ）。
 *
 * 統合では残す側が消える側の iconPath を文字列のまま引き継ぐ（`entityMerge/kinds/*.ts`）ので、
 * ある行のアイコンが別の id のディレクトリにあることがある。自分のディレクトリを掃除するだけでは足りないので、
 * 手放した iconPath（`released`）も対象にする。消す前に必ず `isReferenced` で確かめ、参照が残っていれば消さない。
 *
 * 対象は `<kind>/<id>/<prefix>*`（既定は `icon*`）だけで、同居するほかのファイルや種別の外を指す値には触らない。空になったディレクトリは消す。
 */
export async function cleanupEntityIcons(
  dataDir: string,
  input: CleanupEntityIconsInput
): Promise<void> {
  const ownDir = `${input.kind}/${input.ownerId}`;
  const prefix = input.prefix ?? ICON_PREFIX;
  const isIconPath = iconPathMatcher(input.kind, prefix);
  const own = await listIcons(dataDir, ownDir, prefix);
  const candidates = new Set([...own, ...input.released.filter(isIconPath)]);
  const dirs = new Set([ownDir, ...[...candidates].map((rel) => path.posix.dirname(rel))]);

  // 1 件の失敗で残りの掃除を止めないよう、ファイルごとに警告へ落とす
  await Promise.all([...candidates].map((rel) => removeUnreferenced(dataDir, rel, input)));
  await Promise.all([...dirs].map((dir) => removeIfEmpty(path.join(dataDir, dir))));
}

/** `<kind>/<数字>/<prefix>*` だけを通す。`..` や絶対パス・種別の外は形で弾く */
function iconPathMatcher(kind: string, prefix: string): (p: string | null) => p is string {
  const re = new RegExp(`^${kind}/\\d+/${prefix}[^/]*$`);
  return (p): p is string => p !== null && re.test(p);
}

async function listIcons(dataDir: string, dir: string, prefix: string): Promise<string[]> {
  try {
    const names = await fs.promises.readdir(path.join(dataDir, dir));
    return names.filter((name) => name.startsWith(prefix)).map((name) => `${dir}/${name}`);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
      logger.warn('entityIcon', `Failed to list icons: ${dir}`, { err });
    }
    return [];
  }
}

async function removeUnreferenced(
  dataDir: string,
  rel: string,
  input: CleanupEntityIconsInput
): Promise<void> {
  try {
    if (await input.isReferenced(rel)) return;
    await fs.promises.unlink(path.join(dataDir, rel));
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return;
    logger.warn('entityIcon', `Failed to delete an unused icon: ${rel}`, { err });
  }
}
