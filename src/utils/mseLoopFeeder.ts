/**
 * MSE 区間ループの流し込み器。1 つの SourceBuffer に対して mseLoopPlan の計画関数
 * （planTrim / planAppend / planQuotaRetry）を回す「実行役」。
 *
 * MediaSource の生成・video への付け外し・ManagedMediaSource のイベント・visibilitychange・
 * tick の駆動（timer / timeupdate）は呼び出し側（mseLoopStreamer）の責務で、ここでは
 * 受け取った SourceBuffer と「今の再生位置を返す関数」だけを使う。
 * 断片は URL ごとに都度取得する（HTTP キャッシュ任せ）ため、JS が持つのは処理中の 1 個だけ。
 */
import {
  planAppend,
  planQuotaRetry,
  planTrim,
  type AppendPlan,
  type AppendedPosition,
  type LoopPart,
  type PlanConfig,
  type RemoveRange,
  type TimeRange
} from './mseLoopPlan';

export type FeederFatalReason = 'init' | 'fetch' | 'append' | 'quota';

/** SourceBuffer 互換（実物と FakeSourceBuffer の両方が満たす最小の形） */
export interface FeederSourceBuffer {
  timestampOffset: number;
  readonly updating: boolean;
  readonly buffered: { length: number; start(i: number): number; end(i: number): number };
  appendBuffer(data: ArrayBuffer): void;
  remove(start: number, end: number): void;
  addEventListener(type: 'updateend' | 'error', listener: () => void): void;
  removeEventListener(type: 'updateend' | 'error', listener: () => void): void;
}

export interface MseLoopFeederOptions {
  sourceBuffer: FeederSourceBuffer;
  index: { periodSec: number; parts: LoopPart[] };
  fetchInit: (signal: AbortSignal) => Promise<ArrayBuffer>;
  fetchPart: (partIndex: number, signal: AbortSignal) => Promise<ArrayBuffer>;
  getMediaNow: () => number;
  config?: Partial<PlanConfig>;
  /** 初期化・追記・取得の再試行切れ、容量超過のやり直し切れ。呼ばれたら以後は何もしない */
  onFatal: (reason: FeederFatalReason) => void;
}

export interface MseLoopFeeder {
  /** init を 1 回追記し、先読みぶんを入れて resolve する（再生開始前に await する） */
  start(): Promise<void>;
  /** trim → append（idle まで）。実行中に呼ばれたら実行中の分へまとめる */
  tick(): Promise<void>;
  /** シーク・退避の後に呼ぶ。次の tick で再生位置の周回・断片から付け直す */
  resync(): void;
  pause(): void;
  resume(): void;
  dispose(): void;
}

/** 取得の再試行回数（初回を除く） */
const FETCH_RETRIES = 2;
/** 1 回の tick で追記する断片数の上限（暴走防止） */
const MAX_APPENDS_PER_TICK = 16;

function toRanges(b: FeederSourceBuffer['buffered']): TimeRange[] {
  return Array.from({ length: b.length }, (_, i) => ({ start: b.start(i), end: b.end(i) }));
}

function isQuotaError(e: unknown): boolean {
  return (e as { name?: string } | null)?.name === 'QuotaExceededError';
}

export function createMseLoopFeeder(opts: MseLoopFeederOptions): MseLoopFeeder {
  const { sourceBuffer: sb, index, config, getMediaNow } = opts;
  const abort = new AbortController();
  let last: AppendedPosition | null = null;
  let initDone = false;
  let paused = false;
  let disposed = false;
  let dead = false;
  let running: Promise<void> | null = null;

  const stopped = () => disposed || dead;
  const fatal = (reason: FeederFatalReason) => {
    if (stopped()) return;
    dead = true;
    opts.onFatal(reason);
  };

  /** 操作の後に呼ぶ。updateend で resolve、error で reject */
  const settle = () =>
    new Promise<void>((resolve, reject) => {
      const off = () => {
        sb.removeEventListener('updateend', onEnd);
        sb.removeEventListener('error', onError);
      };
      const onEnd = () => (off(), resolve());
      const onError = () => (off(), reject(new Error('SourceBuffer error')));
      sb.addEventListener('updateend', onEnd);
      sb.addEventListener('error', onError);
    });
  const idle = async () => {
    if (sb.updating) await settle();
  };
  const removeRange = async (r: RemoveRange) => {
    await idle();
    sb.remove(r.startSec, r.endSec);
    await settle();
  };

  /** 取得（再試行込み）。失敗・中断なら null */
  async function fetchRetry(get: () => Promise<ArrayBuffer>): Promise<ArrayBuffer | null> {
    for (let n = 0; n <= FETCH_RETRIES && !stopped(); n += 1) {
      try {
        const data = await get();
        return stopped() ? null : data;
      } catch {
        // 次の試行へ
      }
    }
    return null;
  }

  /** 追記。容量超過は planQuotaRetry に従い消して同じデータでやり直す */
  async function appendData(data: ArrayBuffer, reason: FeederFatalReason): Promise<boolean> {
    for (let quota = 0; ;) {
      try {
        await idle();
        sb.appendBuffer(data);
        await settle();
        return true;
      } catch (e) {
        if (stopped()) return false;
        if (!isQuotaError(e)) return (fatal(reason), false);
        const retry = planQuotaRetry((quota += 1), getMediaNow());
        if (retry.kind === 'fail') return (fatal('quota'), false);
        await removeRange(retry.remove);
      }
    }
  }

  async function appendPlan(plan: Extract<AppendPlan, { kind: 'append' }>): Promise<boolean> {
    const data = await fetchRetry(() => opts.fetchPart(plan.partIndex, abort.signal));
    if (stopped()) return false;
    if (!data) return (fatal('fetch'), false);
    if (plan.offsetChanged) {
      await idle();
      sb.timestampOffset = plan.timestampOffsetSec;
    }
    if (!(await appendData(data, 'append'))) return false;
    last = { iteration: plan.iteration, partIndex: plan.partIndex };
    return true;
  }

  async function tickBody() {
    const trim = planTrim(toRanges(sb.buffered), getMediaNow(), config);
    if (trim) await removeRange(trim);
    for (let i = 0; i < MAX_APPENDS_PER_TICK && !stopped() && !paused; i += 1) {
      const input = { ...index, last, mediaNow: getMediaNow(), buffered: toRanges(sb.buffered) };
      const plan = planAppend(input, config);
      if (plan.kind === 'idle' || !(await appendPlan(plan))) return;
    }
  }

  const tick = (): Promise<void> => {
    if (stopped() || paused || !initDone) return Promise.resolve();
    running ??= tickBody()
      .catch(() => fatal('append'))
      .finally(() => {
        running = null;
      });
    return running;
  };

  async function start() {
    if (initDone || stopped()) return;
    const init = await fetchRetry(() => opts.fetchInit(abort.signal));
    if (stopped()) return;
    if (!init) return fatal('init');
    if (!(await appendData(init, 'init'))) return;
    initDone = true;
    await tick();
  }

  return {
    start,
    tick,
    resync: () => {
      last = null;
    },
    pause: () => {
      paused = true;
    },
    resume: () => {
      paused = false;
    },
    dispose: () => {
      disposed = true;
      abort.abort();
    }
  };
}
