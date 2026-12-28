import type { FinalizeProgress, FinalizeStreamEvent } from '../utils/uploadJobLabel';
import { splitNdjson } from '../utils/ndjsonStream';

export type FinalizeResult =
  | { success: true; variantIds: { slotIndex: number; id: number }[] }
  | { success: false; error: string };

/**
 * finalize NDJSON レスポンスを読み取り、progress イベントを onProgress に渡し、
 * result イベントを返す。HTTP エラー（streaming 前）は throw する。
 */
export async function readFinalizeStream(
  resp: Response,
  onProgress: (fp: FinalizeProgress) => void
): Promise<FinalizeResult> {
  if (!resp.ok) {
    const err = await resp.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || `HTTP ${resp.status}`);
  }

  const reader = resp.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const { lines, rest } = splitNdjson(buffer);
    buffer = rest;
    for (const line of lines) {
      const event = JSON.parse(line) as FinalizeStreamEvent;
      if (event.type === 'progress') {
        onProgress({
          step: event.step,
          done: event.done,
          total: event.total,
          slotOrdinal: event.slotOrdinal,
          slotCount: event.slotCount
        });
      } else if (event.type === 'result') {
        await reader.cancel();
        return event.success
          ? { success: true, variantIds: event.variantIds }
          : { success: false, error: event.error };
      }
    }
  }

  throw new Error('finalize stream ended without result');
}
