/**
 * 閲覧セッションの計測を溜めておく入れ物。時刻は必ず引数で受け取り、内部で `Date.now()` を
 * 呼ばない（テストで時間を進められるようにするため）。
 *
 * 「何を消費量として数えるか」は種別ごとに違う（漫画は表示したページ集合・小説はページの文字幅・
 * 動画は再生位置の進み）ので、その判断は呼び出し側に置き、ここは
 * 「どれだけの滞在時間で、どれだけ消費したか」だけを受け取る。
 */

/**
 * 滞在バケットの下限（ミリ秒）。**サーバー側 `server/helpers/stats/dwellBuckets.ts` の
 * `DWELL_BUCKET_LOWER_MS` と同じ値でなければならない**（片方だけ変えると保存済みデータの
 * 意味が変わる）。境界値はテストで固定してある。
 */
const DWELL_BUCKET_LOWER_MS = [0, 1_000, 3_000, 10_000, 30_000] as const;

/** 1回の PATCH で送る作品尺の増分の上限。これを超える跳びはシーク扱いで捨てる */
const MAX_CONTENT_MS_STEP = 60_000;

export interface ViewSessionDelta {
  activeMsDelta: number;
  contentMsDelta?: number;
  /** [<1s, 1-3s, 3-10s, 10-30s, 30s+] */
  unitDeltas: number[];
  endPos?: number;
}

export interface ViewSessionAccumulatorOptions {
  /** 最後の操作からこの時間を超えた区間は数えない（寝落ち・放置対策） */
  idleLimitMs: number;
  /**
   * アイドル打ち切りを適用するか。動画・音声は再生中に操作が無いのが普通なので false。
   * 再生状態そのものが `setActive` で入ってくるため、時間切れで止める必要がない
   */
  applyIdleTimeout?: boolean;
}

export interface ViewSessionAccumulator {
  start(nowMs: number): void;
  /** 可視性・再生状態の変化。ページ系は「表示中か」、動画・音声は「再生中か」 */
  setActive(active: boolean, nowMs: number): void;
  /** ページめくり・スクロール等。アイドル判定の基準時刻を更新する */
  notifyActivity(nowMs: number): void;
  /** 時間だけ進める（ハートビートの直前などに呼ぶ） */
  tick(nowMs: number): void;
  /** 直前の滞在で消費した量を確定する（ページを離れた時に呼ぶ） */
  commitUnits(nowMs: number, amount: number): void;
  /** 作品尺の進み。負値と大きすぎる跳び（シーク・画質切替）は捨てる */
  addContentMs(deltaMs: number): void;
  setPos(pos: number): void;
  /** 溜まった差分を取り出して空にする。何も無ければ null */
  drain(): ViewSessionDelta | null;
}

function bucketIndexOf(dwellMs: number): number {
  for (let i = DWELL_BUCKET_LOWER_MS.length - 1; i >= 0; i--) {
    if (dwellMs >= DWELL_BUCKET_LOWER_MS[i]) return i;
  }
  return 0;
}

export function createViewSessionAccumulator(
  opts: ViewSessionAccumulatorOptions
): ViewSessionAccumulator {
  const applyIdle = opts.applyIdleTimeout ?? true;

  let lastTickMs = 0;
  let lastActivityMs = 0;
  let active = false;

  let activeMs = 0;
  let contentMs = 0;
  /** 前回 commitUnits からのアクティブ時間。バケットの決定に使う */
  let dwellMs = 0;
  let units = [0, 0, 0, 0, 0];
  let endPos: number | undefined;

  /** 直前の tick から今までの「実際に見ていた時間」を積む */
  function advance(nowMs: number): void {
    const from = lastTickMs;
    lastTickMs = nowMs;
    // 端末の時刻補正やスリープ復帰で Date.now() が巻き戻ることがある
    if (nowMs <= from || !active) return;
    if (!applyIdle) {
      activeMs += nowMs - from;
      dwellMs += nowMs - from;
      return;
    }
    // 「最後の操作から idleLimit まで」だけを数える。1区間ごとに Math.min で頭打ちにすると、
    // 30秒ごとのハートビートで tick する実運用では上限に一度も掛からず、
    // 8時間の寝落ちがそのまま8時間の閲覧になる
    const deadline = lastActivityMs + Math.max(0, opts.idleLimitMs);
    const counted = Math.max(0, Math.min(nowMs, deadline) - from);
    activeMs += counted;
    dwellMs += counted;
  }

  return {
    start(nowMs) {
      lastTickMs = nowMs;
      lastActivityMs = nowMs;
    },
    setActive(next, nowMs) {
      advance(nowMs);
      active = next;
      if (next) lastActivityMs = nowMs;
    },
    notifyActivity(nowMs) {
      advance(nowMs);
      lastActivityMs = nowMs;
    },
    tick(nowMs) {
      advance(nowMs);
    },
    commitUnits(nowMs, amount) {
      advance(nowMs);
      lastActivityMs = nowMs;
      if (amount > 0) units[bucketIndexOf(dwellMs)] += amount;
      // リセットし忘れると2ページ目以降が実際より長い滞在に見え、全部「じっくり読んだ」になる
      dwellMs = 0;
    },
    addContentMs(deltaMs) {
      if (deltaMs <= 0 || deltaMs > MAX_CONTENT_MS_STEP) return;
      contentMs += deltaMs;
    },
    setPos(pos) {
      endPos = pos;
    },
    drain() {
      const hasUnits = units.some((u) => u > 0);
      if (activeMs === 0 && contentMs === 0 && !hasUnits && endPos === undefined) return null;
      const delta: ViewSessionDelta = {
        activeMsDelta: activeMs,
        unitDeltas: units,
        ...(contentMs > 0 ? { contentMsDelta: contentMs } : {}),
        ...(endPos !== undefined ? { endPos } : {})
      };
      activeMs = 0;
      contentMs = 0;
      units = [0, 0, 0, 0, 0];
      endPos = undefined;
      return delta;
    }
  };
}
