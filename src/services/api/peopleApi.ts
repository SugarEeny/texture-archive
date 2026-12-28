import { apiFetch } from '../apiFetch';
import { API_BASE } from './http';
import type {
  CreatorOverviewItem,
  CreatorProfile,
  EntitySuggestionItem,
  EntitySuggestions,
  PublisherOverviewItem,
  PublisherProfile,
  SeriesOverviewItem,
  SeriesProfile
} from './types';

export interface PeopleApi {
  getCreatorOverview: () => Promise<CreatorOverviewItem[]>;
  getCreatorProfile: (id: number) => Promise<CreatorProfile>;
  getPublisherOverview: () => Promise<PublisherOverviewItem[]>;
  getPublisherProfile: (id: number) => Promise<PublisherProfile>;
  getSeriesOverview: () => Promise<SeriesOverviewItem[]>;
  getSeriesProfile: (id: number) => Promise<SeriesProfile>;
  getPeopleSuggestions: () => Promise<EntitySuggestions>;
  /** シリーズの候補ランキング。レスポンスは素の配列（人物候補と違いキー分けが要らない） */
  getSeriesSuggestions: () => Promise<EntitySuggestionItem[]>;
}

export const peopleApi: PeopleApi = {
  getCreatorOverview: async () => {
    const response = await apiFetch(`${API_BASE}/creators/overview`);
    if (!response.ok) throw new Error('クリエイター一覧の取得に失敗しました');
    return response.json();
  },

  getCreatorProfile: async (id) => {
    const response = await apiFetch(`${API_BASE}/creators/${id}/profile`);
    if (!response.ok) throw new Error('クリエイター情報の取得に失敗しました');
    return response.json();
  },

  getPublisherOverview: async () => {
    const response = await apiFetch(`${API_BASE}/publishers/overview`);
    if (!response.ok) throw new Error('パブリッシャー一覧の取得に失敗しました');
    return response.json();
  },

  getPublisherProfile: async (id) => {
    const response = await apiFetch(`${API_BASE}/publishers/${id}/profile`);
    if (!response.ok) throw new Error('パブリッシャー情報の取得に失敗しました');
    return response.json();
  },

  getSeriesOverview: async () => {
    const response = await apiFetch(`${API_BASE}/series/overview`);
    if (!response.ok) throw new Error('シリーズ一覧の取得に失敗しました');
    return response.json();
  },

  getSeriesProfile: async (id) => {
    const response = await apiFetch(`${API_BASE}/series/${id}/profile`);
    if (!response.ok) throw new Error('シリーズ情報の取得に失敗しました');
    return response.json();
  },

  getPeopleSuggestions: async () => {
    const response = await apiFetch(`${API_BASE}/people-suggestions`);
    if (!response.ok) throw new Error('候補一覧の取得に失敗しました');
    return response.json();
  },

  getSeriesSuggestions: async () => {
    const response = await apiFetch(`${API_BASE}/series-suggestions`);
    if (!response.ok) throw new Error('シリーズ候補一覧の取得に失敗しました');
    return response.json();
  }
};
