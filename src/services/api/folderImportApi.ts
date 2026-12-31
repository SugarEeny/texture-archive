import { apiFetch } from '../apiFetch';
import { API_BASE, toApiError } from './http';
import type { TaskSnapshot } from '../../types/backgroundTasks';
import type {
  FolderImportArrangementInput,
  FolderImportFilterKind,
  FolderImportItemDetailDto,
  FolderImportItemDto,
  FolderImportListDto,
  FolderImportPreviewDto,
  FolderImportRunDto,
  FolderImportRunFailure,
  FolderImportSampleRow,
  FolderImportSettings,
  FolderImportSort,
  FolderImportStatusDto,
  FolderImportTargetDto,
  FolderImportWaitingId,
  FolderImportFolderDto,
  FolderImportRegisterNewInput,
  KeptSourceDto,
  SourceCleanupDto,
  SourceCompareMode
} from '../../types/folderImport';

export interface FolderImportScope {
  q?: string;
  scanId?: number;
}
export interface FolderImportItemsQuery extends FolderImportScope {
  kind: FolderImportFilterKind;
  sort?: FolderImportSort;
  page: number;
  pageSize?: number;
}

/** サーバーが 1 回に受ける ID の数 */
const MAX_IDS = 1000;

/** フォルダからの取り込み（`/inbox/folders`。admin 限定。認可の実体はサーバー側） */
export interface FolderImportApi {
  getFolderImportStatus: () => Promise<FolderImportStatusDto>;
  /** 直下のフォルダ。path は移行元からの相対（移行元そのものは ''） */
  getFolderImportFolders: (path: string) => Promise<FolderImportFolderDto[]>;
  /** 走査の前に、実際のファイル名がどう読まれるかを見る */
  getFolderImportSample: (settings: FolderImportSettings) => Promise<FolderImportSampleRow[]>;
  startFolderImportScan: (settings: FolderImportSettings) => Promise<TaskSnapshot>;
  /** 走査はせず、いまの採録・作品と照合し直す */
  startFolderImportRematch: () => Promise<TaskSnapshot>;

  getFolderImportItems: (query: FolderImportItemsQuery) => Promise<FolderImportListDto>;
  getFolderImportItem: (id: number) => Promise<FolderImportItemDetailDto>;
  getFolderImportWaitingIds: (scope: FolderImportScope) => Promise<FolderImportWaitingId[]>;

  /** 変わった件数を返す */
  selectAllFolderImportItems: (
    input: FolderImportScope & { kind: 'id' | 'title'; selected: boolean }
  ) => Promise<number>;
  /** 変わった件数を返す。多いときは分けて送る */
  decideFolderImportItems: (ids: number[], decision: 'target' | 'none' | 'skip') => Promise<number>;
  registerFolderImportItemsAsNew: (input: FolderImportRegisterNewInput) => Promise<number>;
  /** 相手を決める。変わった後の行を返す */
  chooseFolderImportTarget: (
    id: number,
    ref: { contentId: number | null; collectedId: number | null }
  ) => Promise<FolderImportItemDto>;
  /** 1 作品の構成（本体・続き・バリアント・取り込まない）を決めて確定する。変わった後の行を返す */
  saveFolderImportArrangement: (
    id: number,
    input: FolderImportArrangementInput
  ) => Promise<FolderImportItemDto>;
  /** バリアントの案をまとめて確定する。expected は画面で見ていた件数。違えばサーバーが 409 で止める */
  confirmFolderImportVariants: (
    input: FolderImportScope & { kind: 'id' | 'title'; expected: number }
  ) => Promise<number>;
  searchFolderImportTargets: (id: number, q: string) => Promise<FolderImportTargetDto[]>;

  getFolderImportPreview: () => Promise<FolderImportPreviewDto>;
  getLatestFolderImportRun: () => Promise<FolderImportRunDto | null>;
  getFolderImportFailures: () => Promise<FolderImportRunFailure[]>;
  /** expectedCount は確認画面で見ていた件数。違っていればサーバーが 409 で止める */
  startFolderImportRun: (expectedCount: number) => Promise<TaskSnapshot>;
  resumeFolderImportRun: () => Promise<TaskSnapshot>;
  retryFailedFolderImport: () => Promise<TaskSnapshot>;
  /** 残りをやめる。選んだ内容は残る */
  discardFolderImportRun: () => Promise<number>;

  /** 取り込み済みの元ファイルの、フォルダごとの残り */
  getSourceCleanup: () => Promise<SourceCleanupDto>;
  /** 確かめて、元ファイルを消さなかった件 */
  getKeptSources: () => Promise<KeptSourceDto[]>;
  /** 選んだフォルダの元ファイルを消す。expectedCount は画面で見ていた件数。違えばサーバーが 409 で止める */
  startSourceCleanup: (
    scanIds: number[],
    expectedCount: number,
    compare: SourceCompareMode
  ) => Promise<TaskSnapshot>;
}

const BASE = `${API_BASE}/folder-import`;

/** 1 件の見本画像（webp） */
export function folderImportSampleUrl(itemId: number, index: number): string {
  return `${BASE}/items/${itemId}/samples/${index}`;
}

async function get<T>(path: string, fallback: string): Promise<T> {
  const r = await apiFetch(`${BASE}/${path}`);
  if (!r.ok) throw await toApiError(r, fallback);
  return r.json();
}

async function post<T>(path: string, fallback: string, body: object = {}): Promise<T> {
  const r = await apiFetch(`${BASE}/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  if (!r.ok) throw await toApiError(r, fallback);
  return r.json();
}

const startTask = async (path: string, fallback: string, body?: object): Promise<TaskSnapshot> =>
  (await post<{ task: TaskSnapshot }>(path, fallback, body)).task;

function toQuery(values: Record<string, string | number | undefined>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined && value !== '') params.set(key, String(value));
  }
  return params.toString();
}

export const folderImportApi: FolderImportApi = {
  getFolderImportStatus: () => get('status', 'スキャンの一覧の取得に失敗しました'),
  getFolderImportFolders: async (path) => {
    const url = `folders?path=${encodeURIComponent(path)}`;
    return (await get<{ folders: FolderImportFolderDto[] }>(url, 'フォルダの取得に失敗しました'))
      .folders;
  },
  getFolderImportSample: async (settings) =>
    (
      await post<{ rows: FolderImportSampleRow[] }>(
        'sample',
        'ファイル名の見本の取得に失敗しました',
        settings
      )
    ).rows,
  startFolderImportScan: (settings) =>
    startTask('scans', 'スキャンを始められませんでした', settings),
  startFolderImportRematch: () => startTask('rematch', '照合を始められませんでした'),

  getFolderImportItems: ({ kind, q, scanId, sort, page, pageSize }) =>
    get(`items?${toQuery({ kind, q, scanId, sort, page, pageSize })}`, '一覧の取得に失敗しました'),
  getFolderImportItem: (id) => get(`items/${id}`, '詳細の取得に失敗しました'),
  getFolderImportWaitingIds: async ({ q, scanId }) =>
    (
      await get<{ rows: FolderImportWaitingId[] }>(
        `waiting-ids?${toQuery({ q, scanId })}`,
        'ID の一覧の取得に失敗しました'
      )
    ).rows,

  selectAllFolderImportItems: async (input) =>
    (await post<{ changed: number }>('items/select-all', '選択を変えられませんでした', input))
      .changed,
  decideFolderImportItems: async (ids, decision) => {
    let total = 0;
    for (let i = 0; i < ids.length; i += MAX_IDS) {
      const { changed } = await post<{ changed: number }>(
        'items/decide',
        '選択を変えられませんでした',
        { ids: ids.slice(i, i + MAX_IDS), decision }
      );
      total += changed;
    }
    return total;
  },
  registerFolderImportItemsAsNew: async (input) =>
    (
      await post<{ changed: number }>(
        'items/register-new',
        '新規登録の対象にできませんでした',
        input
      )
    ).changed,
  chooseFolderImportTarget: async (id, ref) =>
    (
      await post<{ item: FolderImportItemDto }>(
        `items/${id}/target`,
        '相手を決められませんでした',
        ref
      )
    ).item,
  saveFolderImportArrangement: async (id, input) =>
    (
      await post<{ item: FolderImportItemDto }>(
        `items/${id}/arrangement`,
        '構成を保存できませんでした',
        input
      )
    ).item,
  confirmFolderImportVariants: async (input) =>
    (
      await post<{ changed: number }>(
        'items/confirm-variants',
        'まとめて確定できませんでした',
        input
      )
    ).changed,
  searchFolderImportTargets: async (id, q) =>
    (
      await get<{ targets: FolderImportTargetDto[] }>(
        `items/${id}/targets?${toQuery({ q })}`,
        '作品の検索に失敗しました'
      )
    ).targets,

  getFolderImportPreview: () => get('preview', '取り込む内容の取得に失敗しました'),
  getLatestFolderImportRun: async () =>
    (
      await get<{ run: FolderImportRunDto | null }>(
        'runs/latest',
        '取り込みの状態の取得に失敗しました'
      )
    ).run,
  getFolderImportFailures: async () =>
    (
      await get<{ rows: FolderImportRunFailure[] }>(
        'runs/latest/failures',
        '失敗の一覧の取得に失敗しました'
      )
    ).rows,
  startFolderImportRun: (expectedCount) =>
    startTask('runs', '取り込みを始められませんでした', { expectedCount }),
  resumeFolderImportRun: () => startTask('runs/resume', '取り込みを再開できませんでした'),
  retryFailedFolderImport: () => startTask('runs/retry-failed', '再試行を始められませんでした'),
  discardFolderImportRun: async () =>
    (await post<{ released: number }>('runs/discard', '残りの取り込みをやめられませんでした'))
      .released,

  getSourceCleanup: () => get('source-cleanup', '元ファイルの状態の取得に失敗しました'),
  getKeptSources: async () =>
    (
      await get<{ rows: KeptSourceDto[] }>(
        'source-cleanup/kept',
        '消さなかった一覧の取得に失敗しました'
      )
    ).rows,
  startSourceCleanup: (scanIds, expectedCount, compare) =>
    startTask('source-cleanup', '元ファイルの削除を始められませんでした', {
      scanIds,
      expectedCount,
      compare
    })
};
