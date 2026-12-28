// 描画（psd/clip の decode + sharp encode）は CPU/メモリ負荷が高いため同時 1 本に絞る
// セマフォ（popplerBin.ts の withPopplerSemaphore と同型、上限のみ 1）。
// レイヤー抽出・合成（第2段）も同じ枠を共有するため、待ち行列にいる間だけ
// signal で中断して列から外せるようにする。実行中（fn を呼んだ後）の中断は
// 仕事を止めない — fn は最後まで走り、結果はそのまま返す（描画そのものを
// 途中で切ると排他の前提が崩れるため）
const MAX_CONCURRENCY = 1;
let running = 0;

interface QueueEntry {
  /** 順番が来た時に呼ぶ。abort された entry は queue から取り除かれ、呼ばれない */
  run: () => void;
}
const queue: QueueEntry[] = [];

function abortError(): DOMException {
  return new DOMException('cancelled', 'AbortError');
}

async function acquire(signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    throw abortError();
  }
  if (running < MAX_CONCURRENCY) {
    running++;
    return;
  }
  await new Promise<void>((resolve, reject) => {
    const entry: QueueEntry = {
      run: () => {
        signal?.removeEventListener('abort', onAbort);
        running++;
        resolve();
      }
    };
    const onAbort = () => {
      const index = queue.indexOf(entry);
      // 見つからない = すでに順番が来て run() 済み（実行中）。その場合は何もしない
      if (index === -1) return;
      queue.splice(index, 1);
      reject(abortError());
    };
    signal?.addEventListener('abort', onAbort);
    queue.push(entry);
  });
}

function release(): void {
  running--;
  const next = queue.shift();
  next?.run();
}

export interface WithRenderSemaphoreOptions {
  signal?: AbortSignal;
}

/**
 * 排他実行する（同時 {@link MAX_CONCURRENCY} 本）。待ち行列にいる間に
 * `options.signal` が abort されると、列から外れて AbortError で reject する。
 * すでに abort 済みの signal を渡した場合は fn を呼ばず即座に reject する。
 * fn が例外を投げても投げなくても、スロットは必ず解放される。
 */
export async function withRenderSemaphore<T>(
  fn: () => Promise<T>,
  options?: WithRenderSemaphoreOptions
): Promise<T> {
  await acquire(options?.signal);
  try {
    return await fn();
  } finally {
    release();
  }
}

/** テスト専用: セマフォの実行数・待ち行列をリセットする */
export function resetRenderSemaphoreForTest(): void {
  running = 0;
  queue.length = 0;
}
