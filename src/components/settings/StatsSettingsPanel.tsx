import { ChartColumn, ClipboardList } from 'lucide-react';
import { SettingSwitchRow } from '../viewer/SettingSwitchRow';
import { AdminSettingsDivider } from './AdminSettingsDivider';
import { SettingsSection } from './SettingsSection';
import { SettingSelectRow, KindSelectGrid, type SelectOption } from './StatsSettingFields';
import { useAuth } from '../../contexts/AuthContext';
import { useStatsSettings } from '../../hooks/useStatsSettings';
import type { StatsReadKind, StatsIdleKind } from '../../services/api';
import { CenteredSpinner } from '../common/CenteredSpinner';

/** 日の境界は毎正時のバケットを畳んで日を作るため整数時のみ（04:30 のような境界は表現できない） */
const HOUR_OPTIONS: SelectOption[] = Array.from({ length: 24 }, (_, h) => ({
  value: String(h),
  label: `${h}時`
}));

function formatUtcOffset(minutes: number): string {
  const sign = minutes < 0 ? '-' : '+';
  const abs = Math.abs(minutes);
  const hh = String(Math.floor(abs / 60)).padStart(2, '0');
  const mm = String(abs % 60).padStart(2, '0');
  return `UTC${sign}${hh}:${mm}`;
}

/** 実在するオフセット（UTC-12:00 〜 UTC+14:00）を15分刻みで並べる */
const TZ_OPTIONS: SelectOption[] = Array.from({ length: (840 + 720) / 15 + 1 }, (_, i) => {
  const minutes = -720 + i * 15;
  return { value: String(minutes), label: formatUtcOffset(minutes) };
});

/** 滞在バケットの下限（server/helpers/stats/dwellBuckets.ts の DWELL_BUCKET_LOWER_MS と対応） */
const DWELL_OPTIONS: SelectOption[] = [
  { value: '0', label: '制限なし' },
  { value: '1', label: '1秒以上' },
  { value: '2', label: '3秒以上' },
  { value: '3', label: '10秒以上' },
  { value: '4', label: '30秒以上' }
];

function formatIdleLabel(ms: number): string {
  return ms % 60_000 === 0 ? `${ms / 60_000}分` : `${Math.round(ms / 1000)}秒`;
}

/** 下限はハートビート間隔（30秒）、上限は1時間 */
const IDLE_OPTIONS: SelectOption[] = [
  30_000, 60_000, 120_000, 300_000, 600_000, 900_000, 1_800_000, 3_600_000
].map((ms) => ({ value: String(ms), label: formatIdleLabel(ms) }));

function formatIdleDaysLabel(days: number): string {
  return `${days}日`;
}

/** 放置サブスクの判定日数。1ヶ月未満だと「たまたま読まなかった月」を拾ってしまう */
const SUBSCRIPTION_IDLE_DAYS_OPTIONS: SelectOption[] = [30, 60, 90, 120, 180, 365].map((d) => ({
  value: String(d),
  label: formatIdleDaysLabel(d)
}));

const READ_KINDS: { key: StatsReadKind; label: string }[] = [
  { key: 'manga', label: 'マンガ' },
  { key: 'cg', label: 'CG' },
  { key: 'image', label: '画像' },
  { key: 'novel', label: '小説' }
];

const IDLE_KINDS: { key: StatsIdleKind; label: string }[] = [
  ...READ_KINDS,
  { key: 'video', label: '動画' },
  { key: 'audio', label: '音楽' },
  { key: 'voice', label: 'ボイス' }
];

/**
 * 統計グループ。**個人設定（記録の ON/OFF）とサーバー全体の集計設定が同居する**ため、
 * カテゴリ自体は adminOnly にせず、全体設定ブロックだけを isAdmin で出し分ける
 * （認可の実体はサーバー側の requireAdmin）。
 */
export function StatsSettingsPanel() {
  const { isAdmin } = useAuth();
  const {
    settings,
    userSettings,
    loading,
    patchSettings,
    setReadThreshold,
    setIdleLimit,
    patchUserSettings
  } = useStatsSettings();

  if (loading) return <CenteredSpinner />;
  if (!settings || !userSettings) {
    return <p className='text-sm text-muted-foreground'>統計設定の読み込みに失敗しました</p>;
  }

  return (
    <div className='space-y-8'>
      <SettingsSection
        id='my-stats'
        title='自分の記録'
        icon={ClipboardList}
        scope='account'
        description='OFF にしても記録済みのデータは消えません。'
      >
        <SettingSwitchRow
          label='閲覧の記録'
          description='作品を開いている時間と読んだ量を記録します。OFF にすると以降の閲覧は統計に残りません。'
          checked={userSettings.recordViewSessions}
          onChange={(v) => patchUserSettings({ recordViewSessions: v })}
        />
        <SettingSwitchRow
          label='通信量の記録'
          description='ダウンロード・再生で使った通信量を記録します。'
          checked={userSettings.recordTransfer}
          onChange={(v) => patchUserSettings({ recordTransfer: v })}
        />
      </SettingsSection>

      {isAdmin && (
        <>
          <AdminSettingsDivider />
          <SettingsSection
            id='server-stats'
            title='サーバー全体の集計設定'
            icon={ChartColumn}
            scope='server'
            description='記録済みのデータにも遡って反映されます。'
          >
            <SettingSelectRow
              label='日の境界'
              description='1日の区切りにする時刻。4時なら深夜3時の閲覧は前日に数えます。'
              value={String(settings.dayBoundaryHour)}
              options={HOUR_OPTIONS}
              onChange={(v) => patchSettings({ dayBoundaryHour: Number(v) })}
            />
            <SettingSelectRow
              label='タイムゾーン'
              description='集計に使うローカル時刻。サーバーのタイムゾーン設定には依存しません。'
              value={String(settings.tzOffsetMinutes)}
              options={TZ_OPTIONS}
              formatUnknown={(v) => formatUtcOffset(Number(v))}
              onChange={(v) => patchSettings({ tzOffsetMinutes: Number(v) })}
            />
            <KindSelectGrid
              title='読了と見なす滞在時間'
              description='1ページ（小説は1画面）にこれ以上とどまった分を「読んだ」と数えます。'
              kinds={READ_KINDS}
              options={DWELL_OPTIONS}
              valueOf={(k) => String(settings.readThresholdIndex[k])}
              onChange={(k, v) => setReadThreshold(k, Number(v))}
            />
            <KindSelectGrid
              title='アイドル上限'
              description='無操作がこの時間を超えた分は閲覧時間に数えません。動画・音声は再生状態が優先され、通信が途切れた場合の上限として効きます。'
              kinds={IDLE_KINDS}
              options={IDLE_OPTIONS}
              valueOf={(k) => String(settings.idleLimitMs[k])}
              formatUnknown={(v) => formatIdleLabel(Number(v))}
              onChange={(k, v) => setIdleLimit(k, Number(v))}
            />
            <SettingSelectRow
              label='放置サブスクの判定日数'
              description='支払いが続いているのに、この日数のあいだ新規取得も閲覧も無いサブスクを「見直し候補」として統計に出します。'
              value={String(settings.subscriptionIdleDays)}
              options={SUBSCRIPTION_IDLE_DAYS_OPTIONS}
              formatUnknown={(v) => formatIdleDaysLabel(Number(v))}
              onChange={(v) => patchSettings({ subscriptionIdleDays: Number(v) })}
            />
          </SettingsSection>
        </>
      )}
    </div>
  );
}
