import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('../../services/api', () => ({
  api: {
    getStatsSettings: vi.fn(),
    putStatsSettings: vi.fn(),
    getUserStatsSettings: vi.fn(),
    putUserStatsSettings: vi.fn()
  }
}));

import { api } from '../../services/api';
import { AuthContext } from '../../contexts/AuthContext';
import { StatsSettingsPanel } from './StatsSettingsPanel';
import type { StatsSettings, UserStatsSettings } from '../../services/api';

const settingsFixture = (): StatsSettings => ({
  dayBoundaryHour: 4,
  tzOffsetMinutes: 540,
  readThresholdIndex: { manga: 1, cg: 1, image: 1, novel: 2 },
  idleLimitMs: {
    manga: 300_000,
    cg: 300_000,
    image: 300_000,
    novel: 600_000,
    video: 900_000,
    audio: 900_000,
    voice: 900_000
  },
  subscriptionIdleDays: 90
});

const userFixture = (): UserStatsSettings => ({ recordViewSessions: true, recordTransfer: true });

function renderPanel(role: 'admin' | 'user' = 'admin') {
  return render(
    <AuthContext.Provider
      value={{
        user: { id: 'u1', username: 'x', role },
        isAdmin: role === 'admin',
        loading: false,
        needsSetup: false,
        login: vi.fn(),
        logout: vi.fn(),
        completeSetup: vi.fn()
      }}
    >
      <StatsSettingsPanel />
    </AuthContext.Provider>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.getStatsSettings).mockResolvedValue(settingsFixture());
  vi.mocked(api.getUserStatsSettings).mockResolvedValue(userFixture());
  vi.mocked(api.putStatsSettings).mockImplementation(async (s) => s);
  vi.mocked(api.putUserStatsSettings).mockImplementation(async (s) => s);
});

describe('StatsSettingsPanel（個人設定）', () => {
  it('一般ユーザーにも記録の ON/OFF を表示する', async () => {
    renderPanel('user');
    expect(await screen.findByRole('switch', { name: '閲覧の記録' })).toHaveAttribute(
      'aria-checked',
      'true'
    );
    expect(screen.getByRole('switch', { name: '通信量の記録' })).toBeInTheDocument();
  });

  it('一般ユーザーにはサーバー全体の集計設定を見せない', async () => {
    // カテゴリ自体は個人設定を含むため非 admin にも出す。全体設定だけをパネル内で隠す
    renderPanel('user');
    await screen.findByRole('switch', { name: '閲覧の記録' });
    expect(screen.queryByRole('combobox', { name: '日の境界' })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('combobox', { name: '放置サブスクの判定日数' })
    ).not.toBeInTheDocument();
    expect(screen.queryByText('サーバー全体の集計設定')).not.toBeInTheDocument();
  });

  it('閲覧の記録を OFF にすると個人設定を全キー込みで保存する', async () => {
    // PUT は丸ごと差し替えなので、送らなかったキーは既定へ戻ってしまう
    renderPanel('user');
    await userEvent.click(await screen.findByRole('switch', { name: '閲覧の記録' }));

    await waitFor(() =>
      expect(api.putUserStatsSettings).toHaveBeenCalledWith({
        recordViewSessions: false,
        recordTransfer: true
      })
    );
  });
});

describe('StatsSettingsPanel（全体設定 / admin のみ）', () => {
  it('admin にはサーバー全体の集計設定を表示する', async () => {
    renderPanel('admin');
    expect(await screen.findByRole('combobox', { name: '日の境界' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'タイムゾーン' })).toBeInTheDocument();
    expect(screen.getByText('サーバー全体の集計設定')).toBeInTheDocument();
  });

  it('日の境界は 0〜23 の整数時だけを選ばせる', async () => {
    // 集計は毎正時のバケットを畳んで日を作るため 04:30 のような半端な境界は表現できない
    renderPanel('admin');
    await userEvent.click(await screen.findByRole('combobox', { name: '日の境界' }));

    const options = screen.getAllByRole('option');
    expect(options).toHaveLength(24);
    expect(options[0]).toHaveTextContent('0時');
    expect(options[23]).toHaveTextContent('23時');
    expect(screen.queryByRole('option', { name: /30分/ })).not.toBeInTheDocument();
  });

  it('日の境界を変えると他のキーを保ったまま全体を保存する', async () => {
    renderPanel('admin');
    await userEvent.click(await screen.findByRole('combobox', { name: '日の境界' }));
    await userEvent.click(screen.getByRole('option', { name: '0時' }));

    await waitFor(() =>
      expect(api.putStatsSettings).toHaveBeenCalledWith({
        ...settingsFixture(),
        dayBoundaryHour: 0
      })
    );
  });

  it('読了閾値は種別ごとに独立して変えられる', async () => {
    renderPanel('admin');
    await userEvent.click(
      await screen.findByRole('combobox', { name: '読了と見なす滞在時間: マンガ' })
    );
    await userEvent.click(screen.getByRole('option', { name: '10秒以上' }));

    await waitFor(() =>
      expect(api.putStatsSettings).toHaveBeenCalledWith({
        ...settingsFixture(),
        readThresholdIndex: { manga: 3, cg: 1, image: 1, novel: 2 }
      })
    );
  });

  it('アイドル上限は再生系を含む7種別ぶん表示する', async () => {
    renderPanel('admin');
    await screen.findByRole('combobox', { name: 'アイドル上限: マンガ' });
    for (const label of ['CG', '画像', '小説', '動画', '音楽', 'ボイス']) {
      expect(screen.getByRole('combobox', { name: `アイドル上限: ${label}` })).toBeInTheDocument();
    }
  });

  it('アイドル上限を変えると他種別を保ったまま保存する', async () => {
    renderPanel('admin');
    await userEvent.click(await screen.findByRole('combobox', { name: 'アイドル上限: 動画' }));
    await userEvent.click(screen.getByRole('option', { name: '30分' }));

    await waitFor(() =>
      expect(api.putStatsSettings).toHaveBeenCalledWith({
        ...settingsFixture(),
        idleLimitMs: { ...settingsFixture().idleLimitMs, video: 1_800_000 }
      })
    );
  });

  it('放置サブスクの判定日数を変えると他のキーを保ったまま保存する', async () => {
    // 支払いは続いているのに新規取得も閲覧も無い契約を「見直し候補」として出すしきい値
    renderPanel('admin');
    await userEvent.click(await screen.findByRole('combobox', { name: '放置サブスクの判定日数' }));
    await userEvent.click(screen.getByRole('option', { name: '180日' }));

    await waitFor(() =>
      expect(api.putStatsSettings).toHaveBeenCalledWith({
        ...settingsFixture(),
        subscriptionIdleDays: 180
      })
    );
  });

  it('選択肢に無い判定日数でもそのまま表示する', async () => {
    // スキーマは 1〜3650 日を許すのでセレクトに無い値が保存され得る
    vi.mocked(api.getStatsSettings).mockResolvedValue({
      ...settingsFixture(),
      subscriptionIdleDays: 45
    });
    renderPanel('admin');

    expect(
      await screen.findByRole('combobox', { name: '放置サブスクの判定日数' })
    ).toHaveTextContent('45日');
    expect(api.putStatsSettings).not.toHaveBeenCalled();
  });

  it('選択肢に無い保存値でもそのまま表示する', async () => {
    // API 直叩き等で入った値を、開いただけで既定へ書き換えてしまわない
    vi.mocked(api.getStatsSettings).mockResolvedValue({
      ...settingsFixture(),
      idleLimitMs: { ...settingsFixture().idleLimitMs, video: 45_000 }
    });
    renderPanel('admin');

    expect(await screen.findByRole('combobox', { name: 'アイドル上限: 動画' })).toHaveTextContent(
      '45秒'
    );
    expect(api.putStatsSettings).not.toHaveBeenCalled();
  });
});

describe('StatsSettingsPanel（読み込み）', () => {
  it('取得に失敗したらエラーメッセージを出す（読み込み中のまま固まらせない）', async () => {
    vi.mocked(api.getStatsSettings).mockRejectedValue(new Error('取得できません'));
    renderPanel('admin');

    expect(await screen.findByText('統計設定の読み込みに失敗しました')).toBeInTheDocument();
  });
});
