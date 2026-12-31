import type { Response } from 'express';

export type StepCode =
  | 'saving'
  | 'archiving'
  | 'hashing'
  | 'pdf_saving'
  | 'pdf_analyzing'
  | 'thumbnail'
  // 重複検出用の指紋計算。画像は ImageMeta から選ぶだけで一瞬だが、
  // 動画はフレーム抽出があるので数秒かかる
  | 'fingerprinting'
  // 家族（本体 + バリアント）の差分グループ。候補が多い CG 集では数秒黙る
  | 'diff_grouping'
  | 'rebuilding'
  | 'finalizing';

export type FinalizeEvent =
  | {
      type: 'progress';
      step: StepCode;
      done?: number;
      total?: number;
      slotOrdinal: number;
      slotCount: number;
    }
  | { type: 'result'; success: true; path: string; variantIds: { slotIndex: number; id: number }[] }
  | { type: 'result'; success: false; error: string; step?: StepCode };

/**
 * 進捗・結果の出し先。HTTP では NDJSON の応答へ、サーバー内の裏の処理ではタスクの進捗へ流す
 * （確定処理の本体が express の Response を知らずに済むようにするための境目）。
 */
export type FinalizeEmit = (event: FinalizeEvent) => void;

export function writeFinalizeEvent(res: Response, event: FinalizeEvent): void {
  res.write(JSON.stringify(event) + '\n');
}

type HashEmit = (done: number, total: number, slotOrdinal: number, slotCount: number) => void;

/**
 * persistImageMetas の onProgress から呼ぶラッパー。
 * 書き込み過多を防ぐためスロットリングする（total の 1% 単位、最小 1 件ずつ）。
 * done===total のときは必ず emit する。
 */
export function makeHashProgress(
  emit: HashEmit,
  total: number,
  slotOrdinal: number,
  slotCount: number
): (done: number) => void {
  if (total <= 0) return () => {};
  // 1% 単位で emit（最小 1 件刻み）
  const step = Math.max(1, Math.ceil(total / 100));
  let last = 0;
  return (done: number) => {
    if (done === total || done - last >= step) {
      last = done;
      emit(done, total, slotOrdinal, slotCount);
    }
  };
}
