import type { PrismaClient } from '../../prismaClient';
import { defaultContentRelativePath } from '../contentStorage';
import { getDiskUsage, type DiskUsage } from './diskUsage';
import { scanContents, type OrphanEntry } from './scanContents';
import { measureDataBuckets, type UsageBucketId } from './dataBuckets';
import type { UsageContentRow } from './aggregate';

/**
 * ディスク走査の結果一式。視聴制限はユーザーごとに変わるためここには含めず、
 * 呼び出し側が aggregateUsage で毎回適用する（純粋関数なので安い）。
 */
export interface StorageScan {
  disk: DiskUsage | null;
  buckets: Record<UsageBucketId, number>;
  dataTotal: number;
  bytesByContentId: Map<number, number>;
  orphans: OrphanEntry[];
  orphanBytes: number;
  orphanTruncated: boolean;
  rows: UsageContentRow[];
  contentTypes: { id: string; name: string }[];
  scannedAt: string;
  durationMs: number;
}

let cached: StorageScan | null = null;
let inFlight: Promise<StorageScan> | null = null;

/**
 * 走査結果を返す。既定ではキャッシュを使い、UI の「再スキャン」で force する。
 *
 * TTL は設けない。容量は秒単位で変わるものではなく、10 万ファイル規模で走査に
 * 数秒かかるため、鮮度は scannedAt を見せてユーザーに委ねる方が扱いやすい。
 * 削除 API は成功時に invalidateStorageUsageCache() を呼ぶこと。
 */
export function getStorageUsage(
  dataDir: string,
  db: PrismaClient,
  opts: { force?: boolean } = {}
): Promise<StorageScan> {
  // force はキャッシュだけ捨てて in-flight は引き継ぐ。両方捨てると再スキャンの
  // 連打で走査が積み上がり、重いディスク走査が並走してしまう
  if (opts.force) cached = null;
  if (cached) return Promise.resolve(cached);
  if (inFlight) return inFlight;

  // 同時アクセスで走査が重複しないよう in-flight を共有する。
  // クリアは解決コールバック内で行う。別チェーン（.finally 等）に載せると
  // 呼び出し側の await 再開より 1 マイクロタスク遅れ、その隙に古い Promise が返る。
  let promise: Promise<StorageScan> | null = null;
  // force で作り直された後に古い走査が終わっても、新しい in-flight は消さない
  const clear = (): void => {
    if (inFlight === promise) inFlight = null;
  };
  promise = scanAll(dataDir, db).then(
    (result) => {
      cached = result;
      clear();
      return result;
    },
    (err) => {
      clear();
      throw err;
    }
  );
  inFlight = promise;
  return promise;
}

/** 削除操作の後に呼ぶ。次回アクセスで再走査される */
export function invalidateStorageUsageCache(): void {
  cached = null;
}

export function resetStorageUsageCacheForTest(): void {
  cached = null;
  inFlight = null;
}

async function scanAll(dataDir: string, db: PrismaClient): Promise<StorageScan> {
  const startedAt = Date.now();

  const [disk, rows, contentTypes] = await Promise.all([
    getDiskUsage(dataDir),
    db.content.findMany({
      select: {
        id: true,
        title: true,
        label: true,
        contentTypeId: true,
        parentContentId: true,
        deletedAt: true,
        maturityRatingId: true,
        path: true
      }
    }),
    db.contentType.findMany({ select: { id: true, name: true } })
  ]);

  const scan = await scanContents(dataDir, buildPathToIds(rows));
  const { buckets, total } = await measureDataBuckets(dataDir, scan.total);

  return {
    disk,
    buckets,
    dataTotal: total,
    bytesByContentId: scan.bytesByContentId,
    orphans: scan.orphans,
    orphanBytes: scan.orphanBytes,
    orphanTruncated: scan.orphanTruncated,
    rows,
    contentTypes,
    scannedAt: new Date(startedAt).toISOString(),
    durationMs: Date.now() - startedAt
  };
}

/**
 * content.path（data 相対）から パス → id 配列 のマップを作る。
 * 複数行が同じパスを指すことがあるため配列で持つ（scanContents 側で最小 id に寄せる）。
 * path の無い作品は既定の置き場（contents/{id}）を引く。作成時のサムネイルがそこにあり、
 * 飛ばすと「管理外のファイル」に出ていた。
 */
function buildPathToIds(rows: { id: number; path: string | null }[]): Map<string, number[]> {
  const map = new Map<string, number[]>();
  for (const row of rows) {
    const key = (row.path || defaultContentRelativePath(row.id))
      .replace(/\\/g, '/')
      .replace(/^\/+|\/+$/g, '');
    if (!key) continue;
    const list = map.get(key);
    if (list) list.push(row.id);
    else map.set(key, [row.id]);
  }
  return map;
}
