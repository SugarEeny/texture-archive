// API クライアントの合成モジュール。実装はドメイン別に src/services/api/ 配下へ分割されている。
// 消費側は従来どおり `import { api, ... } from '../services/api'` のままで良い（後方互換 re-export）。
import { contentsApi, type ContentsApi } from './api/contentsApi';
import { tagsApi, type TagsApi } from './api/tagsApi';
import { tagIconApi, type TagIconApi } from './api/tagIconApi';
import { tagCatalogApi, type TagCatalogApi } from './api/tagCatalogApi';
import { masterDataApi, type MasterDataApi } from './api/masterDataApi';
import { subscriptionPlanApi, type SubscriptionPlanApi } from './api/subscriptionPlanApi';
import { platformApi, type PlatformApi } from './api/platformApi';
import { seriesApi, type SeriesApi } from './api/seriesApi';
import { publisherApi, type PublisherApi } from './api/publisherApi';
import { creatorApi, type CreatorApi } from './api/creatorApi';
import { entityMergeApi, type EntityMergeApi } from './api/entityMergeApi';
import {
  subscriptionContractsApi,
  type SubscriptionContractsApi
} from './api/subscriptionContractsApi';
import { mediaApi, type MediaApi } from './api/mediaApi';
import { videoApi, type VideoApi } from './api/videoApi';
import { settingsApi, type SettingsApi } from './api/settingsApi';
import { dashboardApi, type DashboardApi } from './api/dashboardApi';
import { peopleApi, type PeopleApi } from './api/peopleApi';
import { favoritesApi, type FavoritesApi } from './api/favoritesApi';
import { contentListsApi, type ContentListsApi } from './api/contentListsApi';
import { playlistsApi, type PlaylistsApi } from './api/playlistsApi';
import { bookmarkListsApi, type BookmarkListsApi } from './api/bookmarkListsApi';
import { playQueueApi, type PlayQueueApi } from './api/playQueueApi';
import { filterRedirectsApi, type FilterRedirectsApi } from './api/filterRedirectsApi';
import { articleBodyApi, type ArticleBodyApi } from './api/articleBodyApi';
import { contentFamilyApi, type ContentFamilyApi } from './api/contentFamilyApi';
import { contentKindApi, type ContentKindApi } from './api/contentKindApi';
import { bookmarkCarryApi, type BookmarkCarryApi } from './api/bookmarkCarryApi';
import { usersApi, type UsersApi } from './api/usersApi';
import { exportApi, type ExportApi } from './api/exportApi';
import { backupsApi, type BackupsApi } from './api/backupsApi';
import { masterCsvApi, type MasterCsvApi } from './api/masterCsvApi';
import { downloadApi, type DownloadApi } from './api/downloadApi';
import { storageApi, type StorageApi } from './api/storageApi';
import { statsApi, type StatsApi } from './api/statsApi';
import { carryoverApi, type CarryoverApi } from './api/carryoverApi';
import { duplicatesApi, type DuplicatesApi } from './api/duplicatesApi';
import { diffGroupsApi, type DiffGroupsApi } from './api/diffGroupsApi';
import { comicInfoBulkApi, type ComicInfoBulkApi } from './api/comicInfoBulkApi';
import { inboxApi, type InboxApi } from './api/inboxApi';
import { inboxFilesApi, type InboxFilesApi } from './api/inboxFilesApi';
import { inboxPaymentsApi, type InboxPaymentsApi } from './api/inboxPaymentsApi';
import { inboxPlansApi, type InboxPlansApi } from './api/inboxPlansApi';
import { inboxCreatorsApi, type InboxCreatorsApi } from './api/inboxCreatorsApi';
import { inboxPublishersApi, type InboxPublishersApi } from './api/inboxPublishersApi';
import { inboxSameCreatorsApi, type InboxSameCreatorsApi } from './api/inboxSameCreatorsApi';
import { inboxTagsApi, type InboxTagsApi } from './api/inboxTagsApi';
import { folderImportApi, type FolderImportApi } from './api/folderImportApi';
import { roleAliasApi, type RoleAliasApi } from './api/roleAliasApi';
import { creatorTypeApi, type CreatorTypeApi } from './api/creatorTypeApi';
import { termAliasApi, type TermAliasApi } from './api/termAliasApi';

export type Api = ContentsApi &
  TagsApi &
  TagIconApi &
  TagCatalogApi &
  MasterDataApi &
  SubscriptionPlanApi &
  PlatformApi &
  SeriesApi &
  PublisherApi &
  CreatorApi &
  EntityMergeApi &
  SubscriptionContractsApi &
  MediaApi &
  VideoApi &
  SettingsApi &
  DashboardApi &
  PeopleApi &
  FavoritesApi &
  ContentListsApi &
  PlaylistsApi &
  BookmarkListsApi &
  PlayQueueApi &
  FilterRedirectsApi &
  ArticleBodyApi &
  ContentFamilyApi &
  ContentKindApi &
  BookmarkCarryApi &
  UsersApi &
  ExportApi &
  BackupsApi &
  MasterCsvApi &
  DownloadApi &
  StorageApi &
  StatsApi &
  CarryoverApi &
  DuplicatesApi &
  DiffGroupsApi &
  ComicInfoBulkApi &
  InboxApi &
  InboxFilesApi &
  InboxPaymentsApi &
  InboxPlansApi &
  InboxCreatorsApi &
  InboxPublishersApi &
  InboxSameCreatorsApi &
  InboxTagsApi &
  FolderImportApi &
  RoleAliasApi &
  CreatorTypeApi &
  TermAliasApi;

export const api: Api = {
  ...contentsApi,
  ...tagsApi,
  ...tagIconApi,
  ...tagCatalogApi,
  ...masterDataApi,
  ...subscriptionPlanApi,
  ...platformApi,
  ...seriesApi,
  ...publisherApi,
  ...creatorApi,
  ...entityMergeApi,
  ...subscriptionContractsApi,
  ...mediaApi,
  ...videoApi,
  ...settingsApi,
  ...dashboardApi,
  ...peopleApi,
  ...favoritesApi,
  ...contentListsApi,
  ...playlistsApi,
  ...bookmarkListsApi,
  ...playQueueApi,
  ...filterRedirectsApi,
  ...articleBodyApi,
  ...contentFamilyApi,
  ...contentKindApi,
  ...bookmarkCarryApi,
  ...usersApi,
  ...exportApi,
  ...backupsApi,
  ...masterCsvApi,
  ...downloadApi,
  ...storageApi,
  ...statsApi,
  ...carryoverApi,
  ...duplicatesApi,
  ...diffGroupsApi,
  ...comicInfoBulkApi,
  ...inboxApi,
  ...inboxFilesApi,
  ...inboxPaymentsApi,
  ...inboxPlansApi,
  ...inboxCreatorsApi,
  ...inboxPublishersApi,
  ...inboxSameCreatorsApi,
  ...inboxTagsApi,
  ...folderImportApi,
  ...roleAliasApi,
  ...creatorTypeApi,
  ...termAliasApi
};

export { registerPageVersion } from './api/mediaApi';
export { buildContentDownloadUrl, buildArchiveEntryDownloadUrl } from './api/downloadApi';
// 403 の判定だけは値（クラスと述語）なので type 再 export では届かない。
// 統計フックを介さず api を直接叩く画面が「権限不足」を握り潰せるように出しておく
export { StatsForbiddenError, isStatsForbiddenError } from './api/statsApi';
export type { ManagedUser, CreateUserInput, UpdateUserInput } from './api/usersApi';
export type { ContentListPatch } from './api/contentListsApi';
export type { PlayQueueResponse } from './api/playQueueApi';
export type { CreateTagInput, TagCategoryInput, UpdateTagInput } from './api/tagsApi';
export type {
  TagRemapOp,
  TagRemapPreview,
  TagRemapPreviewOp,
  TagRemapPreviewTarget,
  TagRemapAppliedOp,
  TagRemapResult
} from './api/tagsApi';
export type { DashboardInput, DashboardMetaPatch } from './api/dashboardApi';
export type {
  CarryoverValues,
  CarryoverCandidate,
  CarryoverCandidatesResponse
} from './api/carryoverApi';
export type * from './api/storageApi';
export type * from './api/statsApi';
export type * from './api/inboxApi';
export type * from './api/inboxFilesApi';
export type * from './api/inboxPaymentsApi';
export type * from './api/inboxPlansApi';
export type * from './api/inboxCreatorsApi';
export type * from './api/roleAliasApi';
export type * from './api/creatorTypeApi';
export type * from './api/entityMergeApi';
export type * from './api/termAliasApi';
export type * from './api/tagCatalogApi';
export * from './api/types';
