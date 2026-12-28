import { apiFetch, ApiError } from '../apiFetch';
import { API_BASE } from './http';
import type {
  StatsActivity,
  StatsHealth,
  StatsLibrary,
  StatsListParams,
  StatsMoney,
  StatsQueryParams,
  StatsRankingParams,
  StatsRankings,
  StatsTags,
  StatsTransfer
} from './statsReadTypes';

/** ViewSession.unitKind。page = 枚数 / char = 文字数 / ms = 再生ミリ秒 */
export type ViewUnitKind = 'page' | 'char' | 'ms';

export interface StartViewSessionInput {
  contentId: number;
  fileIndex?: number;
  unitKind: ViewUnitKind;
  /** 開始位置（ページ番号 / 文字オフセット / ミリ秒） */
  startPos?: number;
}

export interface ViewSessionBeat {
  /** 実閲覧時間の増分（アイドル除外後） */
  activeMsDelta?: number;
  /** 動画・音声のみ: 作品尺で進んだ時間の増分 */
  contentMsDelta?: number;
  /** 滞在バケット別の消費量の増分。[<1s, 1-3s, 3-10s, 10-30s, 30s+] */
  unitDeltas?: number[];
  endPos?: number;
  /** 離脱の合図 */
  final?: boolean;
}

/** 滞在バケットで読了を判定する種別（ページ / 文字を数えるもの） */
export type StatsReadKind = 'manga' | 'cg' | 'image' | 'novel';

/** アイドル上限を持つ種別。再生系（video/audio/voice）はハートビート断の保険として効く */
export type StatsIdleKind = StatsReadKind | 'video' | 'audio' | 'voice';

/**
 * 集計の「意味」を決めるサーバー全体の設定（`GET /settings/stats`）。
 * 個人ごとに変えられると同じ閲覧が人によって別の日・別の読了判定になるため全体設定。
 * **PUT は admin 限定**（GET は表示用に全員可）。
 */
export interface StatsSettings {
  /** 日の変わり目（ローカル時刻の時）。整数時のみ */
  dayBoundaryHour: number;
  /** 集計に使うローカル時刻の UTC オフセット（分）。JST = 540 */
  tzOffsetMinutes: number;
  /** 種別ごとの読了閾値（滞在バケット index。この index 以上の滞在を「読んだ」と見なす） */
  readThresholdIndex: Record<StatsReadKind, number>;
  /** 種別ごとのアイドル上限（ミリ秒）。無操作がこれを超えた分は閲覧時間に数えない */
  idleLimitMs: Record<StatsIdleKind, number>;
  /**
   * 放置サブスクの判定日数。支払いは続いているのに、この日数のあいだ
   * 新規取得も閲覧も無い契約を「見直し候補」として統計に出す
   */
  subscriptionIdleDays: number;
}

/** 自分の記録を残すかどうかだけの個人設定（`GET/PUT /settings/user-stats`） */
export interface UserStatsSettings {
  /** 閲覧セッション（ViewSession）を記録するか */
  recordViewSessions: boolean;
  /** 自分の通信量（TransferHourly）を記録するか */
  recordTransfer: boolean;
}

// 読み取り系のレスポンス型は statsReadTypes.ts（行数規約のため分離）。
// 消費側が import 元を意識しなくて済むようここから再 export する
export type * from './statsReadTypes';

/**
 * 権限不足（403）。**通常のエラーと型で区別する**のが要点。
 *
 * `/stats/money` と金額系ランキングは非 admin では必ず 403 になる。これを普通の失敗として
 * 扱うと一般ユーザーの画面にエラーが出続けるので、呼び出し側が「その節を出さない」を
 * 選べるようにしている（{@link isStatsForbiddenError}）。
 */
export class StatsForbiddenError extends Error {
  readonly status = 403;

  constructor(message: string) {
    super(message);
    this.name = 'StatsForbiddenError';
  }
}

export function isStatsForbiddenError(e: unknown): e is StatsForbiddenError {
  return e instanceof StatsForbiddenError;
}

export interface StatsApi {
  /** 閲覧セッションを開始する。既に直近で開始済みなら同じ id が返る */
  startViewSession: (input: StartViewSessionInput) => Promise<number>;
  /**
   * ハートビート。差分を送るとサーバー側で加算される。
   * **失敗しても投げない** — 計測は付随機能で、閲覧の操作を壊してはいけない
   */
  beatViewSession: (
    sessionId: number,
    beat: ViewSessionBeat,
    opts?: { keepalive?: boolean }
  ) => Promise<void>;
  getStatsSettings: () => Promise<StatsSettings>;
  /** **全体を丸ごと差し替える**（サーバーは受け取った形でそのまま保存するため部分送信不可）。admin 限定 */
  putStatsSettings: (settings: StatsSettings) => Promise<StatsSettings>;
  getUserStatsSettings: () => Promise<UserStatsSettings>;
  /** 全体設定と同じく丸ごと差し替える。送らなかったキーはサーバー側の既定へ戻る */
  putUserStatsSettings: (settings: UserStatsSettings) => Promise<UserStatsSettings>;
  getStatsActivity: (params?: StatsQueryParams) => Promise<StatsActivity>;
  getStatsTransfer: (params?: StatsQueryParams) => Promise<StatsTransfer>;
  getStatsLibrary: (params?: StatsQueryParams) => Promise<StatsLibrary>;
  getStatsHealth: (params?: StatsQueryParams) => Promise<StatsHealth>;
  /** 金額系 metric は admin 限定（403 は {@link StatsForbiddenError}） */
  getStatsRankings: (params?: StatsRankingParams) => Promise<StatsRankings>;
  getStatsTags: (params?: StatsListParams) => Promise<StatsTags>;
  /** **admin 限定**。非 admin では {@link StatsForbiddenError} を投げる */
  getStatsMoney: (params?: StatsListParams) => Promise<StatsMoney>;
}

/** サーバーが返す拒否理由（404 など）を優先して伝える */
async function failWith(r: Response, fallback: string): Promise<never> {
  const err = await r.json().catch(() => ({}));
  throw new Error((err as { error?: string }).error || fallback);
}

/** 読み取り系はパスと失敗時の日本語しか違わないので表で持つ */
const READ_FALLBACK = {
  activity: '閲覧統計の取得に失敗しました',
  transfer: '通信量の取得に失敗しました',
  library: '蔵書統計の取得に失敗しました',
  health: '蔵書の健全性の取得に失敗しました',
  rankings: 'ランキングの取得に失敗しました',
  tags: 'タグ統計の取得に失敗しました',
  money: '支出統計の取得に失敗しました'
} as const;

const FORBIDDEN_FALLBACK = 'この統計には管理者権限が必要です';

/** **値が undefined のキーは載せない**（サーバー既定のキャッシュキーを共有するため） */
function buildStatsQuery(params: StatsRankingParams): string {
  const q = new URLSearchParams();
  if (params.scope) q.set('scope', params.scope);
  if (params.from) q.set('from', params.from);
  if (params.to) q.set('to', params.to);
  if (params.granularity) q.set('granularity', params.granularity);
  if (params.metric) q.set('metric', params.metric);
  if (params.limit !== undefined) q.set('limit', String(params.limit));
  const qs = q.toString();
  return qs ? `?${qs}` : '';
}

async function getStats<T>(path: keyof typeof READ_FALLBACK, params: StatsRankingParams) {
  const r = await apiFetch(`${API_BASE}/stats/${path}${buildStatsQuery(params)}`);
  if (r.ok) return (await r.json()) as T;
  const err = (await r.json().catch(() => ({}))) as { error?: string };
  // 403 だけは型で区別する（非 admin にとっては正常な応答であり、見せる種類の失敗ではない）
  if (r.status === 403) throw new StatsForbiddenError(err.error || FORBIDDEN_FALLBACK);
  throw new ApiError(r.status, err.error || READ_FALLBACK[path]);
}

export const statsApi: StatsApi = {
  startViewSession: async (input) => {
    const r = await apiFetch(`${API_BASE}/stats/session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input)
    });
    if (!r.ok) return failWith(r, '閲覧セッションの開始に失敗しました');
    const body = (await r.json()) as { sessionId: number };
    return body.sessionId;
  },

  beatViewSession: async (sessionId, beat, opts = {}) => {
    // 送信失敗を握り潰す。ページを閉じる瞬間の送信は落ちて当たり前で、
    // ここで投げるとビューアー側の cleanup が未処理の rejection を撒く
    await apiFetch(`${API_BASE}/stats/session/${sessionId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(beat),
      ...(opts.keepalive ? { keepalive: true } : {})
    }).catch(() => undefined);
  },

  getStatsSettings: async () => {
    const r = await apiFetch(`${API_BASE}/settings/stats`);
    if (!r.ok) return failWith(r, '統計設定の取得に失敗しました');
    return r.json();
  },

  putStatsSettings: async (settings) => {
    const r = await apiFetch(`${API_BASE}/settings/stats`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(settings)
    });
    if (!r.ok) return failWith(r, '統計設定の保存に失敗しました');
    return r.json();
  },

  getUserStatsSettings: async () => {
    const r = await apiFetch(`${API_BASE}/settings/user-stats`);
    if (!r.ok) return failWith(r, '記録設定の取得に失敗しました');
    return r.json();
  },

  putUserStatsSettings: async (settings) => {
    const r = await apiFetch(`${API_BASE}/settings/user-stats`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(settings)
    });
    if (!r.ok) return failWith(r, '記録設定の保存に失敗しました');
    return r.json();
  },

  getStatsActivity: (params = {}) => getStats<StatsActivity>('activity', params),
  getStatsTransfer: (params = {}) => getStats<StatsTransfer>('transfer', params),
  getStatsLibrary: (params = {}) => getStats<StatsLibrary>('library', params),
  getStatsHealth: (params = {}) => getStats<StatsHealth>('health', params),
  getStatsRankings: (params = {}) => getStats<StatsRankings>('rankings', params),
  getStatsTags: (params = {}) => getStats<StatsTags>('tags', params),
  getStatsMoney: (params = {}) => getStats<StatsMoney>('money', params)
};
