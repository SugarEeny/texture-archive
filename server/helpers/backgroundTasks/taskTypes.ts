/**
 * バックグラウンドで走る長い処理の共通の型。
 *
 * **フロントはこのファイルを `import type` で参照する**（`src/types/backgroundTasks.ts`）。
 * 手で写すと、片方だけ増やしても両側の型検査が通ってしまい実機だけが落ちる
 * （finalize の StepCode で実際に踏んだ → docs/lessons.md）。
 */

/** running 以外は終了済み。人が破棄するまで一覧に残る */
export type TaskStatus = 'running' | 'succeeded' | 'failed' | 'canceled';

/**
 * 種別ごとの内訳。1 本のバーに混ぜない。
 * 指紋の計算は画像と動画で 1 件あたりのコストが 100 倍以上違うので、
 * 合計だけ出すと進み方が途中で激変し、残り時間も当たらない。
 */
export interface TaskStep {
  key: string;
  label: string;
  done: number;
  total: number;
}

/** 失敗した 1 件。件数だけだと「壊れたファイルがどれか」を追えない */
export interface TaskFailure {
  title: string;
  reason: string;
}

/**
 * 件数の内訳。どのタスクでも使える汎用の口。
 * `TaskStep` の done/total とは別物 — steps は toSnapshot が合計してバーの done/total を
 * 作るため、結果の分類件数（スキップ理由など）をここへ混ぜるとバーが壊れる。
 */
export interface TaskCounter {
  key: string;
  label: string;
  count: number;
}

/** 直近に処理した 1 件の記録。完了画面の「何が起きたか」の手がかり */
export interface TaskRecent {
  title: string;
  detail: string;
}

/** 画面に出す 1 タスクの状態。ポーリングでそのまま JSON になる */
export interface TaskSnapshot {
  /** 種類キー。同じ種類は同時に 1 つまで */
  id: string;
  label: string;
  status: TaskStatus;
  done: number;
  total: number;
  steps: TaskStep[];
  /** 今処理しているものの名前 */
  detail: string | null;
  startedAt: string;
  finishedAt: string | null;
  /** 残り時間の推定。根拠が足りないときは null（当てずっぽうを出さない） */
  etaMs: number | null;
  /** 失敗の記録。上限まで。落とした分は failureCount との差で分かる */
  failures: TaskFailure[];
  /** 失敗の総数。failures.length と食い違うのは上限で切ったとき */
  failureCount: number;
  /** 終了時の要約 1 行 */
  summary: string | null;
  /** 件数の内訳。countUp を呼んだ順。終了後も残る（完了画面が読む） */
  counters: TaskCounter[];
  /** 直近に処理した記録。新しい順で上限 10。終了後も残る */
  recent: TaskRecent[];
}

/** 実処理側がレジストリへ報告するための口 */
export interface TaskContext {
  /** 内訳を宣言する。total の合計がタスク全体の total になる */
  setSteps(steps: TaskStep[]): void;
  /** 今なにを処理しているか。並列だと最後に書いた者が勝つ（表示専用なので許容） */
  setDetail(detail: string | null): void;
  /** 1 件完了。elapsedMs は残り時間の推定に使う */
  advance(stepKey: string, elapsedMs: number): void;
  recordFailure(title: string, reason: string): void;
  /** 内訳を +1 する。同じ key なら count を積み、label は最後に渡した値になる */
  countUp(key: string, label: string): void;
  /** 直近の記録に積む。新しい順で保持し、上限を超えたら最古から落とす */
  recordRecent(title: string, detail: string): void;
  /** 次の 1 件を始める前に見る。true なら止める */
  isCanceled(): boolean;
}
