import type { DuplicateScanStats } from '@/types/duplicates';

interface Props {
  stats: DuplicateScanStats;
}

/**
 * スキャンの内訳（`DuplicateCandidatesHeader` の「内訳」を開いたときだけ出す）。
 * 沈んだ面（§6.4 の `--muted` 単色）に載せる。
 */
export function DuplicateScanStatsDetails({ stats }: Props) {
  return (
    <div className='rounded-lg bg-muted p-3'>
      <div className='space-y-1 text-xs text-muted-foreground'>
        <p>
          精査前 {stats.candidatePairs} / 精査済み {stats.verifiedPairs}
        </p>
        <p>
          捨てたバケット {stats.droppedBuckets}（作品参照 {stats.droppedRows}）
        </p>
        <p>
          ハッシュ {stats.fingerprintRows} 行 / 縮退で除外 {stats.degenerateSkipped} 点
        </p>
        {stats.perBlock.map((b) => (
          <p key={b.blockNo}>
            ブロック {b.blockNo}: 異なるキー {b.distinctKeys} / 最大バケット {b.maxBucket}
          </p>
        ))}
      </div>
    </div>
  );
}
