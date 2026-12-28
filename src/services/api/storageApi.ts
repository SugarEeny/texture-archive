import { apiFetch } from '../apiFetch';
import { API_BASE } from './http';

export interface DiskUsage {
  total: number;
  /** 一般ユーザーが実際に書き込める空き（df の Avail 相当） */
  free: number;
  used: number;
}

export interface UsageBucket {
  id: string;
  bytes: number;
}

export interface ContentTypeUsage {
  id: string;
  name: string;
  bytes: number;
  count: number;
}

export interface VariantUsage {
  id: number;
  title: string;
  /** バリアントの表示名。同一グループはタイトルを共有するため内訳の識別に使う */
  label: string | null;
  bytes: number;
}

export interface ContentUsage {
  id: number;
  title: string;
  /** 本体の表示名。内訳の `main` 行に使う */
  label: string | null;
  contentTypeId: string | null;
  /** 自身 + バリアントの合計 */
  bytes: number;
  ownBytes: number;
  variants: VariantUsage[];
  /**
   * 親が視聴制限で見えないため単独行に昇格したバリアントかどうか。
   * 作品ページへ飛ぶと見えない親へリダイレクトされ 404 になるので、リンクにしない。
   */
  isVariant: boolean;
}

export interface ContentUsageList {
  /** 容量の降順で上位のみ。サーバー側で切られている */
  items: ContentUsage[];
  /** 一覧から溢れた作品数 */
  restCount: number;
  /** 一覧から溢れた作品の合計容量 */
  restBytes: number;
}

export interface OrphanEntry {
  /** data 相対パス */
  path: string;
  bytes: number;
}

export interface StorageOverview {
  /** statfs に失敗する環境では null */
  disk: DiskUsage | null;
  data: { total: number; buckets: UsageBucket[] };
  contentTypes: ContentTypeUsage[];
  contents: ContentUsageList;
  trash: { bytes: number; count: number };
  orphans: { items: OrphanEntry[]; bytes: number; truncated: boolean };
  scannedAt: string;
  durationMs: number;
}

export type StagingLeftoverReason = 'no-content' | 'finalized';

export interface StagingLeftover {
  contentId: number;
  bytes: number;
  reason: StagingLeftoverReason;
}

export interface TranscodeLeftover {
  name: string;
  bytes: number;
}

export interface StorageCleanupTargets {
  staging: { items: StagingLeftover[]; activeCount: number };
  transcode: { items: TranscodeLeftover[] };
  pageCache: { bytes: number };
  /**
   * どの採録からも参照されていないサムネイル画像。**ファイル名は返らない**
   * （内部のハッシュ名で人にも UI にも意味が無い）ので、件数と合計容量だけで見せる
   */
  inboxThumbnails: { count: number; bytes: number };
  /**
   * 採録の作品ファイルまわりの残骸（放置された束・行の無い束ディレクトリ・
   * tusd に残った採録用アップロード）。識別子は返さない（人にも UI にも意味が無い）
   */
  inboxFiles: { count: number; bytes: number };
  /**
   * 届いたプロフィール（クリエイター・パブリッシャー）とプランのどれからも参照されていない画像。
   * パスは返らないので、件数と合計容量だけで見せる
   */
  inboxProfileImages: { count: number; bytes: number };
}

export interface DeleteStagingResult {
  deleted: number[];
  skipped: { contentId: number; reason: string }[];
  deletedBytes: number;
}

export interface StorageApi {
  /** force を付けるとサーバー側のキャッシュを捨てて再走査する */
  getStorageOverview: (opts?: { force?: boolean }) => Promise<StorageOverview>;
  getStorageCleanupTargets: () => Promise<StorageCleanupTargets>;
  deletePageCache: () => Promise<{ deletedBytes: number }>;
  deleteStagingLeftovers: (contentIds: number[]) => Promise<DeleteStagingResult>;
  deleteTranscodeLeftovers: () => Promise<{ deleted: string[]; deletedBytes: number }>;
  /** 採録サムネイルの孤児。対象はサーバーが削除直前に判定し直すので、こちらは何も送らない */
  deleteInboxThumbnailOrphans: () => Promise<{ deletedCount: number; deletedBytes: number }>;
  /** プロフィール・プランの画像の孤児。対象はサーバーが削除直前に判定し直すので、こちらは何も送らない */
  deleteInboxProfileImageOrphans: () => Promise<{ deletedCount: number; deletedBytes: number }>;
  /** 採録の作品ファイルまわりの残骸。対象はサーバーが削除直前に判定し直すので、こちらは何も送らない */
  deleteInboxFileLeftovers: () => Promise<{ deletedCount: number; deletedBytes: number }>;
}

/** サーバーが返す拒否理由（403 など）を優先して伝える */
async function failWith(r: Response, fallback: string): Promise<never> {
  const err = await r.json().catch(() => ({}));
  throw new Error((err as { error?: string }).error || fallback);
}

export const storageApi: StorageApi = {
  getStorageOverview: async (opts = {}) => {
    const url = opts.force
      ? `${API_BASE}/storage/overview?force=1`
      : `${API_BASE}/storage/overview`;
    const r = await apiFetch(url);
    if (!r.ok) return failWith(r, 'ストレージ情報の取得に失敗しました');
    return r.json();
  },

  getStorageCleanupTargets: async () => {
    const r = await apiFetch(`${API_BASE}/storage/cleanup-targets`);
    if (!r.ok) return failWith(r, '削除候補の取得に失敗しました');
    return r.json();
  },

  deletePageCache: async () => {
    const r = await apiFetch(`${API_BASE}/storage/page-cache`, { method: 'DELETE' });
    if (!r.ok) return failWith(r, 'ページキャッシュの削除に失敗しました');
    return r.json();
  },

  deleteStagingLeftovers: async (contentIds) => {
    const r = await apiFetch(`${API_BASE}/storage/staging`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contentIds })
    });
    if (!r.ok) return failWith(r, 'アップロード残骸の削除に失敗しました');
    return r.json();
  },

  deleteTranscodeLeftovers: async () => {
    const r = await apiFetch(`${API_BASE}/storage/transcode`, { method: 'DELETE' });
    if (!r.ok) return failWith(r, 'トランスコード残骸の削除に失敗しました');
    return r.json();
  },

  deleteInboxThumbnailOrphans: async () => {
    const r = await apiFetch(`${API_BASE}/storage/inbox-thumbnails`, { method: 'DELETE' });
    if (!r.ok) return failWith(r, '採録サムネイルの削除に失敗しました');
    return r.json();
  },

  deleteInboxProfileImageOrphans: async () => {
    const r = await apiFetch(`${API_BASE}/storage/inbox-profile-images`, { method: 'DELETE' });
    if (!r.ok) return failWith(r, 'プロフィール・プランの画像の削除に失敗しました');
    return r.json();
  },

  deleteInboxFileLeftovers: async () => {
    const r = await apiFetch(`${API_BASE}/storage/inbox-files`, { method: 'DELETE' });
    if (!r.ok) return failWith(r, '作品ファイル残骸の削除に失敗しました');
    return r.json();
  }
};
