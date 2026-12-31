import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, waitFor, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { SETTINGS_CATEGORIES } from './settingsCategories';
import { SETTINGS_SEARCH_INDEX } from './settingsSearchIndex';
import { resolveSettingsView } from './settingsNavigation';
import { DEFAULT_DOCUMENT_VIEWER_SETTINGS } from '../../utils/document/viewerSettings';
import { createMockDashboardSummary } from '../../test-utils/mockDashboard';
import { createMockLicenseIndex, mockLicenseFetch } from '../../test-utils/mockLicenses';
import type { ViewerSettings } from '../../types/viewer';

// 本物の画面を全部描き、索引と突き合わせる。外部依存（API）だけをモックし、
// 条件つきの項目もすべて出る値にする（縦読み・秒数で次へ・縮小と WebP が ON）
const surface = { direction: 'ttb', layout: 'single', imageGap: 0, pageMode: 'paged' } as const;
const viewer: ViewerSettings = {
  manga: { pc: surface, sp: surface },
  cg: { pc: surface, sp: surface },
  image: { pc: surface, sp: surface },
  text: { pc: DEFAULT_DOCUMENT_VIEWER_SETTINGS, sp: DEFAULT_DOCUMENT_VIEWER_SETTINGS },
  imageCommon: { interpolation: 'auto', interpolationRules: [], fitUpscale: false }
};

vi.mock('next-themes', () => ({ useTheme: () => ({ theme: 'system', setTheme: vi.fn() }) }));
vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1', username: 'alice', role: 'admin' }, isAdmin: true })
}));
vi.mock('../../contexts/useTagData', () => ({
  useTagData: () => ({ allTags: [], isLoaded: true })
}));
vi.mock('../../contexts/PersistentAudioContext', () => ({
  useAudioQueue: () => ({ repeatMode: 'none', setRepeatMode: vi.fn() })
}));
vi.mock('../../utils/pip', () => ({ canUsePiP: () => true }));
vi.mock('../../services/auth', () => ({ getSessions: async () => [], changePassword: vi.fn() }));
vi.mock('../../services/api/apiKeysApi', () => ({
  getApiKeys: async () => ({ keys: [], grantableScopes: [] })
}));
vi.mock('../../services/uploadSettingsApi', () => ({
  getUploadSettings: async () => ({
    maxFileBytes: 2 ** 30,
    diskReserveBytes: 2 ** 30,
    inboxFilesTotalBytes: 2 ** 30,
    inboxMainKindOrder: ['images', 'video', 'audio', 'text', 'other'],
    inboxVariantContentTypes: { images: 'cg', audio: 'voice' },
    taskHistoryRetentionDays: 30
  })
}));
vi.mock('../../services/duplicateSettingsApi', () => ({
  getDuplicateSettings: async () => ({
    fingerprintOnUpload: { image: true, video: true, audio: true }
  })
}));
vi.mock('../../services/imageImportSettingsApi', () => {
  const on = { resize: { enabled: true, maxSize: 512 }, webp: { enabled: true, quality: 80 } };
  return { getImageImportSettings: async () => ({ icon: on, banner: on }) };
});
vi.mock('../../services/api', () => ({ api: {} }));

import { api } from '../../services/api';

const kinds = (keys: string[], value: number) => Object.fromEntries(keys.map((k) => [k, value]));

beforeEach(() => {
  Object.assign(api, {
    getDashboards: async () => [createMockDashboardSummary({ id: 'd1' })],
    getHomeSetting: async () => ({ kind: 'contents' }),
    getNewBadgeSetting: async () => ({
      enabled: true,
      days: 7,
      basis: 'created',
      hideOpened: true
    }),
    getTagOrderSetting: async () => ({ order: 'usage' }),
    getBookmarkListPlaybackSetting: async () => ({
      point: 'seconds',
      pointSeconds: 10,
      page: 'seconds',
      pageSeconds: 10,
      keepPlaying: false,
      keepProgress: true
    }),
    getSharedVisibilitySetting: async () => ({
      bookmarkLists: true,
      contentLists: true,
      playlists: true,
      dashboards: true
    }),
    getViewerSettings: async () => viewer,
    getCompletionListsConfig: async () => [],
    getServerInfo: async () => ({
      videoCodecs: { h264: true, hevc: false, av1: false },
      hwAccel: []
    }),
    getVideoSettings: async () => ({ preferredCodec: 'h264' }),
    getUserStatsSettings: async () => ({ recordViewSessions: true, recordTransfer: true }),
    getStatsSettings: async () => ({
      dayBoundaryHour: 4,
      tzOffsetMinutes: 540,
      subscriptionIdleDays: 90,
      readThresholdIndex: kinds(['manga', 'cg', 'image', 'novel'], 1),
      idleLimitMs: kinds(['manga', 'cg', 'image', 'novel', 'video', 'audio', 'voice'], 300_000)
    })
  });
  vi.stubGlobal('fetch', mockLicenseFetch(createMockLicenseIndex()));
});

const ENTRIES = SETTINGS_CATEGORIES.flatMap((c) => c.entries);
const squash = (text: string | null) => (text ?? '').replace(/\s/g, '');

/** 入れ子の行（「アイコン」の中の「縮小する」など）は、外側の 1 件として数える */
function outermostSettings(root: Element): HTMLElement[] {
  const self = root instanceof HTMLElement && root.dataset.setting !== undefined ? [root] : [];
  if (self.length > 0) return self;
  return [...root.querySelectorAll<HTMLElement>('[data-setting]')].filter(
    (el) => !el.parentElement?.closest('[data-setting]')
  );
}

async function renderEntry(entryId: string): Promise<Element> {
  const { Panel, key } = resolveSettingsView(SETTINGS_CATEGORIES, entryId);
  const { container } = render(
    <MemoryRouter>
      <Panel />
    </MemoryRouter>
  );
  await act(async () => {});
  await waitFor(() => expect(container.textContent).not.toMatch(/読み込み中/));
  // 自分の画面を持つ項目と「このアプリについて」は画面全体、ほかはその節だけを見る
  if (key === entryId) return container;
  const section = container.querySelector(`#settings-${entryId}`);
  if (!section) throw new Error(`節が無い: settings-${entryId}`);
  return section;
}

describe('設定の検索の索引と画面', () => {
  it('索引の場所は、すべてナビの項目にある（逆も）', () => {
    expect([...new Set(SETTINGS_SEARCH_INDEX.map((g) => g.entryId))]).toEqual(
      ENTRIES.map((e) => e.id)
    );
  });

  it.each(ENTRIES.map((e) => [e.label, e.id]))('%s（%s）', async (_label, entryId) => {
    const root = await renderEntry(entryId);
    const groups = SETTINGS_SEARCH_INDEX.filter((g) => g.entryId === entryId);
    const items = groups.flatMap((g) => g.items);
    const rows = outermostSettings(root);

    // 項目名の過不足（片方だけに足した・言い換えた）と並び
    expect(items.map((i) => i.label)).toEqual(rows.map((el) => el.dataset.setting));
    // 見出しと説明文が画面と食い違っていないか
    const headings = [...root.querySelectorAll('h3')].map((h) => h.textContent);
    for (const g of groups) if (g.heading) expect(headings).toContain(g.heading);
    items.forEach((item, i) => {
      for (const word of item.words ?? []) {
        expect(squash(rows[i].textContent)).toContain(squash(word));
      }
      if (item.shownBy) expect(items.map((x) => x.label)).toContain(item.shownBy);
    });
  });
});
