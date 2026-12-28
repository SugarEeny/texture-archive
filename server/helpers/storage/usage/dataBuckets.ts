import * as fs from 'fs';
import * as path from 'path';
import { measureTree, ScanSemaphore, SCAN_CONCURRENCY, withSem } from './walk';
import { CONTENTS_DIR_NAME } from './scanContents';

/** 用途別内訳のバケット。UI のラベル付けもこの id を使う */
export type UsageBucketId =
  | 'contents'
  | 'cachePage'
  | 'staging'
  | 'transcode'
  | 'tusdUploads'
  | 'other';

export interface DataBucketsResult {
  buckets: Record<UsageBucketId, number>;
  /** = 全バケットの合計 */
  total: number;
}

const CACHE_DIR_NAME = '.cache';
const PAGE_CACHE_SUBDIR = 'page';

/** data 直下の名前 → バケット。ここに無いものは全て other に落ちる */
const DIRECT_BUCKETS: Record<string, UsageBucketId> = {
  '.staging': 'staging',
  '.transcode': 'transcode',
  '.tusd_uploads': 'tusdUploads'
};

/**
 * data 直下を 1 回列挙して用途別に振り分ける。
 * 未知の名前は other に積むため、合計は引き算ではなく実測の積み上げになり必ず整合する。
 * contents は scanContents が既に測っているので再走査せず引数の値を使う。
 */
export async function measureDataBuckets(
  dataDir: string,
  contentsTotal: number
): Promise<DataBucketsResult> {
  const buckets: Record<UsageBucketId, number> = {
    contents: contentsTotal,
    cachePage: 0,
    staging: 0,
    transcode: 0,
    tusdUploads: 0,
    other: 0
  };
  const sem = new ScanSemaphore(SCAN_CONCURRENCY);

  const entries = await withSem(sem, () =>
    fs.promises.readdir(dataDir, { withFileTypes: true }).catch(() => null)
  );

  await Promise.all(
    (entries ?? []).map(async (entry) => {
      const { name } = entry;
      if (name === CONTENTS_DIR_NAME) return;

      const abs = path.join(dataDir, name);
      if (name === CACHE_DIR_NAME) {
        await measureCacheDir(abs, sem, buckets);
        return;
      }

      const bytes = await measureTree(abs, sem);
      buckets[DIRECT_BUCKETS[name] ?? 'other'] += bytes;
    })
  );

  const total = Object.values(buckets).reduce((a, b) => a + b, 0);
  return { buckets, total };
}

/** .cache 配下は page だけを分離し、他のキャッシュは other 扱いにする */
async function measureCacheDir(
  abs: string,
  sem: ScanSemaphore,
  buckets: Record<UsageBucketId, number>
): Promise<void> {
  const subs = await withSem(sem, () =>
    fs.promises.readdir(abs, { withFileTypes: true }).catch(() => null)
  );

  await Promise.all(
    (subs ?? []).map(async (sub) => {
      const bytes = await measureTree(path.join(abs, sub.name), sem);
      if (sub.name === PAGE_CACHE_SUBDIR) buckets.cachePage += bytes;
      else buckets.other += bytes;
    })
  );
}
