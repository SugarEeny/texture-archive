/**
 * seed.ts から使う窓口。作品ごとに add し、最後に flush でまとめて配置する。
 *
 * flush = キャッシュの準備（並列・上限つき）→ 1 作品ずつ配置と DB 行 → 差分グループ。
 * flush は前回の flush 以降に add した作品だけを扱うので、分けて呼べる（seed は購入の作品を
 * 進捗の前に、残りを最後に置く）。置き先は owner から決まるので、owner の行を作った後に呼ぶ。
 * キャッシュの掃除は最後の finish でだけ行う（途中で掃除すると、後の flush が使うキーまで消す）。
 */
import type { PrismaClient } from '../../server/helpers/prismaClient';
import { computeAndPersistDiffGroups } from '../../server/helpers/diffGroups/computeDiffGroups';
import { clearPageCache } from '../../server/helpers/pageCache';
import { logger } from '../../server/helpers/logger';
import { findFfmpeg } from './avGenerate';
import { materializeContent, writeDbOnlyRows, type MaterializeEnv } from './materialize';
import { removeSeedDirs } from './seedDirs';
import { generateSpecFiles, needsFfmpeg } from './seedFileGenerate';
import {
  defaultConcurrency,
  ensureAllCached,
  pruneCache,
  resolveCacheRoot,
  type GenerateFiles
} from './seedFileCache';
import { cacheKey, type SeedFileSpec } from './seedFileSpec';

const MOD = 'seedFileSession';

export interface SeedFileSessionOptions {
  /** 既定: 環境変数 SEED_FILES が '0' でなければ true */
  enabled?: boolean;
  /** 既定: SEED_FILES_FINGERPRINT === 'all' */
  fingerprintAll?: boolean;
  cacheRoot?: string;
  concurrency?: number;
  /** 既定: 同梱の ffmpeg を探す。null を渡すと「無い」扱い */
  ffmpeg?: string | null;
  /** 生成関数の差し替え（テスト用） */
  generate?: (spec: SeedFileSpec, dir: string, ffmpeg: string | null) => Promise<void>;
}

export interface SeedFileSession {
  add(contentId: number, spec: SeedFileSpec): void;
  /** 最初の片付け。目印付きのフォルダを消し、消した id のページキャッシュも消す */
  cleanup(dataDir: string): Promise<number[]>;
  flush(db: PrismaClient, dataDir: string): Promise<void>;
  /** 全件が成功していれば、このセッションで使わなかったキャッシュを掃除する */
  finish(): Promise<void>;
}

export async function cleanupSeedFiles(dataDir: string): Promise<number[]> {
  const removed = await removeSeedDirs(dataDir);
  for (const id of removed) await clearPageCache(dataDir, id);
  return removed;
}

/** 差分グループは家族（本体 + バリアント）単位。根の id を重複なく集める */
async function familyRoots(db: PrismaClient, ids: number[]): Promise<number[]> {
  const rows = await db.content.findMany({
    where: { id: { in: ids } },
    select: { id: true, parentContentId: true }
  });
  return [...new Set(rows.map((r) => r.parentContentId ?? r.id))];
}

export function createSeedFileSession(options: SeedFileSessionOptions = {}): SeedFileSession {
  const enabled = options.enabled ?? process.env.SEED_FILES !== '0';
  const fingerprintAll = options.fingerprintAll ?? process.env.SEED_FILES_FINGERPRINT === 'all';
  const root = options.cacheRoot ?? resolveCacheRoot();
  let pending: Array<{ contentId: number; spec: SeedFileSpec }> = [];
  const usedKeys = new Set<string>();
  let anyFailed = false;

  return {
    add(contentId, spec) {
      pending.push({ contentId, spec });
    },
    cleanup: cleanupSeedFiles,
    async flush(db, dataDir) {
      const started = Date.now();
      const items = pending;
      pending = [];
      if (items.length === 0) return;
      const env: MaterializeEnv = { db, dataDir, fingerprintAll };
      if (!enabled) {
        for (const { contentId, spec } of items) await writeDbOnlyRows(db, contentId, spec);
        logger.info(MOD, 'SEED_FILES=0: DB だけの行を作りました', { works: items.length });
        return;
      }

      const ffmpeg = options.ffmpeg !== undefined ? options.ffmpeg : await findFfmpeg();
      const noFfmpeg = (spec: SeedFileSpec) => needsFfmpeg(spec) && !ffmpeg;
      if (items.some((i) => noFfmpeg(i.spec))) {
        logger.warn(MOD, 'ffmpeg が無いため、音声・動画の作品は DB だけの行にします');
      }

      const generate: GenerateFiles = (spec, dir) =>
        (options.generate ?? generateSpecFiles)(spec, dir, ffmpeg);
      const targets = items.filter((i) => !noFfmpeg(i.spec));
      const { dirs, failed } = await ensureAllCached(
        root,
        targets.map((i) => i.spec),
        generate,
        options.concurrency ?? defaultConcurrency()
      );
      for (const t of targets) usedKeys.add(cacheKey(t.spec));
      if (failed.length > 0) anyFailed = true;
      logger.info(MOD, 'キャッシュを用意しました', {
        works: targets.length,
        ms: Date.now() - started
      });

      const imageIds: number[] = [];
      for (const { contentId, spec } of items) {
        const dir = dirs.get(cacheKey(spec));
        if (!dir) {
          await writeDbOnlyRows(db, contentId, spec);
          continue;
        }
        const result = await materializeContent(env, contentId, spec, dir);
        if (result === 'files' && (spec.kind === 'pages' || spec.kind === 'images')) {
          imageIds.push(contentId);
        }
      }

      for (const rootId of await familyRoots(db, imageIds)) {
        try {
          await computeAndPersistDiffGroups(db, dataDir, rootId);
        } catch (error) {
          logger.warn(MOD, '差分グループの計算に失敗しました', { rootId, error: String(error) });
        }
      }

      logger.info(MOD, '作品ファイルの配置が終わりました', {
        works: items.length,
        ms: Date.now() - started
      });
    },
    async finish() {
      // 全件成功したときだけ、このセッションで参照しなかったキャッシュを掃除する
      if (!enabled || anyFailed || usedKeys.size === 0) return;
      const removed = await pruneCache(root, usedKeys);
      if (removed > 0) logger.info(MOD, '古いキャッシュを掃除しました', { removed });
    }
  };
}
