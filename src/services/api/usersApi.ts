import { apiFetch, ApiError } from '../apiFetch';
import { API_BASE } from './http';
import type { UserRole } from '../auth';

/** 管理画面が扱うユーザー。passwordHash はサーバー側で除外されるため型にも含めない */
export interface ManagedUser {
  id: string;
  username: string;
  role: UserRole;
  /** 無効化されていれば ISO 8601、有効なら null */
  disabledAt: string | null;
  /** 閲覧を許可された MaturityRating の id。**空配列 = 制限なし** */
  maturityAllows: string[];
  /** レーティング未設定の作品を見せるか（制限ユーザーにのみ効く） */
  allowUnratedContent: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CreateUserInput {
  username: string;
  password: string;
  role?: UserRole;
}

/** 省略したフィールドは変更しない。password は指定時のみ再設定される */
export interface UpdateUserInput {
  username?: string;
  password?: string;
  role?: UserRole;
  disabled?: boolean;
  /** 丸ごと置き換わる。空配列で制限解除 */
  maturityAllows?: string[];
  allowUnratedContent?: boolean;
}

export interface UsersApi {
  getUsers: () => Promise<ManagedUser[]>;
  createUser: (data: CreateUserInput) => Promise<ManagedUser>;
  updateUser: (id: string, data: UpdateUserInput) => Promise<ManagedUser>;
  deleteUser: (id: string) => Promise<void>;
}

const jsonInit = (method: string, body: unknown) => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body)
});

async function unwrap<T>(response: Response, fallbackMessage: string): Promise<T> {
  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new ApiError(response.status, err.error || fallbackMessage);
  }
  return response.json();
}

export const usersApi: UsersApi = {
  getUsers: async () => {
    const response = await apiFetch(`${API_BASE}/users`);
    return unwrap(response, 'ユーザー一覧の取得に失敗しました');
  },

  createUser: async (data) => {
    const response = await apiFetch(`${API_BASE}/users`, jsonInit('POST', data));
    return unwrap(response, 'ユーザーの作成に失敗しました');
  },

  updateUser: async (id, data) => {
    const response = await apiFetch(`${API_BASE}/users/${id}`, jsonInit('PUT', data));
    return unwrap(response, 'ユーザーの更新に失敗しました');
  },

  deleteUser: async (id) => {
    const response = await apiFetch(`${API_BASE}/users/${id}`, { method: 'DELETE' });
    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      throw new ApiError(response.status, err.error || 'ユーザーの削除に失敗しました');
    }
  }
};
