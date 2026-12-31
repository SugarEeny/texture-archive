import { apiFetch } from '../apiFetch';
import { API_BASE, toApiError } from './http';
import type {
  TagDecisionResponse,
  TagInboxResponse,
  TagRegisterOptions,
  TagSplitRequest,
  TagUsageResponse
} from '../../../server/helpers/inbox/tags/tagInboxDtoTypes';

// 応答の形はサーバ側の中立モジュールが持つ。写さず import して再 export する
export * from '../../../server/helpers/inbox/tags/tagInboxDtoTypes';

/** 採録に出てくる未登録のタグをさばく画面（`/inbox/tags`） */
export interface InboxTagsApi {
  /** 「出さない」も返す。絞り込みは画面でする */
  getInboxTags: () => Promise<TagInboxResponse>;
  /** 選んだタグを付ける作品の数（重なりは 1 回）と、採録の例。何も書かない */
  getInboxTagUsage: (names: string[]) => Promise<TagUsageResponse>;
  registerInboxTags: (
    input: { names: string[] } & TagRegisterOptions
  ) => Promise<TagDecisionResponse>;
  aliasInboxTags: (input: { names: string[]; tagId: number }) => Promise<TagDecisionResponse>;
  /** 1 つの表記を複数のタグに分ける。元の表記は、分けた先の全部の別名になる */
  splitInboxTags: (input: TagSplitRequest) => Promise<TagDecisionResponse>;
  /** 一覧に出さない / また出す */
  hideInboxTags: (input: { names: string[]; hidden: boolean }) => Promise<void>;
}

async function post(path: string, body: object, fallback: string) {
  const r = await apiFetch(`${API_BASE}/inbox/tags/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  if (!r.ok) throw await toApiError(r, fallback);
  return r.json();
}

export const inboxTagsApi: InboxTagsApi = {
  getInboxTags: async () => {
    const r = await apiFetch(`${API_BASE}/inbox/tags`);
    if (!r.ok) throw await toApiError(r, '未登録のタグの取得に失敗しました');
    return r.json();
  },
  getInboxTagUsage: (names) => post('usage', { names }, '作品の数の取得に失敗しました'),
  registerInboxTags: (input) => post('register', input, 'タグの登録に失敗しました'),
  aliasInboxTags: (input) => post('alias', input, '別名の登録に失敗しました'),
  splitInboxTags: (input) => post('split', input, 'タグを分けられませんでした'),
  hideInboxTags: async (input) => {
    await post('hide', input, '一覧に出すかどうかの変更に失敗しました');
  }
};
