import type { AccessScope } from '../contentScope';
import type { PrismaClient } from '../prismaClient';
import { unpackFingerprint } from './audioBer';
import { buildBlockIndex, type BlockIndexStats, type FingerprintKind } from './blockIndex';
import { collectPairs } from './collectPairs';
import { BUCKET_LIMIT, MAX_CANDIDATE_PAIRS, MIN_BLOCK_HITS } from './duplicateConstants';
import { loadScanInputs } from './loadScanInputs';
import { verifyAudioPair, verifyImagePair, type AudioTrackPoints } from './verifyPair';

/**
 * 重複候補をスキャンする。
 *
 * 結果は保存しない。画面を開くたびに索引から作り直すので、作品を編集・削除しても
 * 結果が陳腐化しない。保存するのは「これは重複ではない」という人の判断だけ。
 */

export interface ScanOptions {
  scope: AccessScope;
  /** 返すペアの上限 */
  limit?: number;
}

export interface DuplicatePair {
  a: number;
  b: number;
  kind: FingerprintKind;
  /** 何ブロックで当たったか。一致の強さ */
  hits: number;
  matched: number;
  compared: number;
  ratio: number;
  verified: boolean;
  /** 画面に出す根拠 */
  reason: string;
  /** false なら別プラットフォーム版どうし（この機能の主目的） */
  samePlatform: boolean;
}

export interface ScanStats extends Pick<
  BlockIndexStats,
  'droppedBuckets' | 'droppedRows' | 'degenerateSkipped' | 'perBlock'
> {
  scannedWorks: number;
  fingerprintRows: number;
  /** 精査する前の候補ペア数 */
  candidatePairs: number;
  verifiedPairs: number;
  /** 却下済みとして落としたペア数 */
  dismissedPairs: number;
  /** 上限に達して新規ペアの追加を止めたか */
  truncated: boolean;
}

export async function scanDuplicates(
  db: PrismaClient,
  options: ScanOptions
): Promise<{ pairs: DuplicatePair[]; stats: ScanStats }> {
  const input = await loadScanInputs(db, options.scope);

  // 作品ごとに「種別」と「代表点」をまとめる。1 作品の指紋は 1 種別しか持たない
  const byWork = new Map<number, { kind: FingerprintKind; hashes: string[] }>();
  for (const f of input.fingerprints) {
    const found = byWork.get(f.contentId);
    if (found === undefined) byWork.set(f.contentId, { kind: f.kind, hashes: [f.hash] });
    else found.hashes.push(f.hash);
  }

  const { buckets, stats: indexStats } = buildBlockIndex(input.fingerprints, {
    bucketLimit: BUCKET_LIMIT
  });
  const { pairs: candidates, truncated } = collectPairs(buckets, {
    maxCandidatePairs: MAX_CANDIDATE_PAIRS,
    minHits: MIN_BLOCK_HITS
  });

  let dismissedPairs = 0;
  const alive = candidates.filter((p) => {
    if (!input.isDismissed(p.a, p.b)) return true;
    dismissedPairs++;
    return false;
  });

  const audioTracks = await loadAudioTracks(db, alive, byWork);

  const pairs: DuplicatePair[] = [];
  for (const c of alive) {
    const wa = byWork.get(c.a);
    const wb = byWork.get(c.b);
    // 種別が食い違うペアは索引の作りからは生まれないが、念のため落とす
    if (wa === undefined || wb === undefined || wa.kind !== wb.kind) continue;

    const v =
      wa.kind === 'audio'
        ? verifyAudioPair(audioTracks.get(c.a) ?? [], audioTracks.get(c.b) ?? [])
        : verifyImagePair({ hashes: wa.hashes }, { hashes: wb.hashes });

    pairs.push({
      a: c.a,
      b: c.b,
      kind: wa.kind,
      hits: c.hits,
      matched: v.matched,
      compared: v.compared,
      ratio: v.ratio,
      verified: v.verified,
      reason: v.reason,
      samePlatform: input.works.get(c.a)?.platformId === input.works.get(c.b)?.platformId
    });
  }

  // 精査を通ったものを先に、次に確からしさの高い順
  pairs.sort(
    (x, y) =>
      Number(y.verified) - Number(x.verified) || y.ratio - x.ratio || y.hits - x.hits || x.a - y.a
  );
  const verifiedPairs = pairs.filter((p) => p.verified).length;
  const limited = options.limit === undefined ? pairs : pairs.slice(0, options.limit);

  return {
    pairs: limited,
    stats: {
      scannedWorks: input.works.size,
      fingerprintRows: input.fingerprints.length,
      candidatePairs: alive.length,
      verifiedPairs,
      dismissedPairs,
      truncated,
      droppedBuckets: indexStats.droppedBuckets,
      droppedRows: indexStats.droppedRows,
      degenerateSkipped: indexStats.degenerateSkipped,
      perBlock: indexStats.perBlock
    }
  };
}

/** 音声の候補ペアに出てくる作品のフル指紋だけを読む（BER の精査に要る） */
async function loadAudioTracks(
  db: PrismaClient,
  candidates: readonly { a: number; b: number }[],
  byWork: ReadonlyMap<number, { kind: FingerprintKind }>
): Promise<Map<number, AudioTrackPoints[]>> {
  const ids = new Set<number>();
  for (const c of candidates) {
    if (byWork.get(c.a)?.kind === 'audio') ids.add(c.a);
    if (byWork.get(c.b)?.kind === 'audio') ids.add(c.b);
  }
  const out = new Map<number, AudioTrackPoints[]>();
  if (ids.size === 0) return out;

  const rows = await db.audioFingerprint.findMany({
    where: { contentId: { in: [...ids] } },
    select: { contentId: true, fileIndex: true, fingerprint: true }
  });
  for (const r of rows) {
    const list = out.get(r.contentId) ?? [];
    list.push({ fileIndex: r.fileIndex, words: unpackFingerprint(r.fingerprint) });
    out.set(r.contentId, list);
  }
  return out;
}
