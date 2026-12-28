// @vitest-environment node
import { describe, it, expect, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { Request } from 'express';
import {
  parseStatsQuery,
  parseLimit,
  STATS_PERIOD_START,
  STATS_PERIOD_END,
  toDayOptions,
  loadStatsOptions,
  loadStatsSettings
} from './params';
import { defaultStatsSettings } from '../../helpers/appSettings';
import type { AccessScope } from '../../helpers/contentScope';

const scope: AccessScope = {
  userId: 'u1',
  isAdmin: false,
  allowedMaturityIds: null,
  allowUnrated: true
};

function req(query: Record<string, string> = {}, over: Partial<AccessScope> = {}): Request {
  return { query, scope: { ...scope, ...over } } as unknown as Request;
}

describe('parseStatsQuery', () => {
  it('既定は scope=me / granularity=day / 全期間', () => {
    // フロントの「全期間」は from/to を送らない（statsPeriod.ts の resolvePeriodRange）。
    // 既定を「直近N日」にすると、期間セレクタの選択肢に無い範囲が黙って混ざる
    const q = parseStatsQuery(req());

    expect(q.scope).toBe('me');
    expect(q.userId).toBe('u1');
    expect(q.granularity).toBe('day');
    expect(q.from.getTime()).toBe(STATS_PERIOD_START.getTime());
    expect(q.to.getTime()).toBe(STATS_PERIOD_END.getTime());
  });

  it('既定の期間はリクエストごとに変わらない（キャッシュキーが毎回変わらない）', () => {
    // to の既定を Date.now() にすると、同じ「全期間」の要求が毎回別キーになりキャッシュが死ぬ
    expect(parseStatsQuery(req()).keyParts).toEqual(parseStatsQuery(req()).keyParts);
  });

  it('scope=all は集計対象ユーザーを持たない', () => {
    const q = parseStatsQuery(req({ scope: 'all' }));

    expect(q.scope).toBe('all');
    expect(q.userId).toBeNull();
  });

  it('scope=me のキーは userId を含む（他人の集計を返さない）', () => {
    const mine = parseStatsQuery(req({}, { userId: 'u1' })).keyParts.join('|');
    const theirs = parseStatsQuery(req({}, { userId: 'u2' })).keyParts.join('|');

    expect(mine).toContain('u1');
    expect(mine).not.toBe(theirs);
  });

  it('scope=all のキーは userId を含まない（全ユーザーで共有できる）', () => {
    const a = parseStatsQuery(req({ scope: 'all' }, { userId: 'u1' })).keyParts.join('|');
    const b = parseStatsQuery(req({ scope: 'all' }, { userId: 'u2' })).keyParts.join('|');

    expect(a).toBe(b);
  });

  it('from / to を ISO 文字列から読む', () => {
    const q = parseStatsQuery(
      req({ from: '2026-01-01T00:00:00.000Z', to: '2026-02-01T00:00:00Z' })
    );

    expect(q.from.toISOString()).toBe('2026-01-01T00:00:00.000Z');
    expect(q.to.toISOString()).toBe('2026-02-01T00:00:00.000Z');
    expect(q.keyParts.join('|')).toContain('2026-01-01T00:00:00.000Z');
  });

  it('granularity を受ける', () => {
    expect(parseStatsQuery(req({ granularity: 'weekdayHour' })).granularity).toBe('weekdayHour');
  });

  it('不正な scope は 400', () => {
    expect(() => parseStatsQuery(req({ scope: 'others' }))).toThrow(
      expect.objectContaining({ status: 400 })
    );
  });

  it('不正な granularity は 400', () => {
    expect(() => parseStatsQuery(req({ granularity: 'week' }))).toThrow(
      expect.objectContaining({ status: 400 })
    );
  });

  it('日付として読めない from は 400', () => {
    expect(() => parseStatsQuery(req({ from: 'yesterday' }))).toThrow(
      expect.objectContaining({ status: 400 })
    );
  });

  it('from が to より後なら 400', () => {
    expect(() =>
      parseStatsQuery(req({ from: '2026-03-01T00:00:00Z', to: '2026-01-01T00:00:00Z' }))
    ).toThrow(expect.objectContaining({ status: 400 }));
  });

  it('force=1 で再集計を要求できる', () => {
    expect(parseStatsQuery(req({ force: '1' })).force).toBe(true);
    expect(parseStatsQuery(req()).force).toBe(false);
  });
});

describe('parseLimit', () => {
  it('未指定は既定値', () => {
    expect(parseLimit(undefined, 20)).toBe(20);
  });

  it('数値を読む', () => {
    expect(parseLimit('5', 20)).toBe(5);
  });

  it('上限で頭打ちにする（一覧が無制限に膨らむのを防ぐ）', () => {
    expect(parseLimit('9999', 20)).toBe(200);
  });

  it('0 以下・数値でない値は 400', () => {
    expect(() => parseLimit('0', 20)).toThrow(expect.objectContaining({ status: 400 }));
    expect(() => parseLimit('abc', 20)).toThrow(expect.objectContaining({ status: 400 }));
  });
});

describe('toDayOptions', () => {
  it('設定の日境界・TZ をそのまま集計オプションへ移す', () => {
    // プロセスの TZ ではなく設定値で日を切る（本番 Docker は UTC・開発機は JST）
    expect(toDayOptions({ dayBoundaryHour: 4, tzOffsetMinutes: 540 })).toEqual({
      boundaryHour: 4,
      tzOffsetMinutes: 540
    });
  });
});

const tmpDirs: string[] = [];
function makeDataDir(stats?: Record<string, unknown>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-stats-params-'));
  tmpDirs.push(dir);
  if (stats) {
    fs.writeFileSync(
      path.join(dir, 'settings.json'),
      JSON.stringify({
        version: 15,
        video: { preferredCodec: 'h264' },
        completionLists: [],
        stats
      }),
      'utf8'
    );
  }
  return dir;
}

afterEach(() => {
  for (const d of tmpDirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

describe('loadStatsSettings', () => {
  it('settings.json が無ければ出荷時既定を返す', async () => {
    expect(await loadStatsSettings(makeDataDir())).toEqual(defaultStatsSettings);
  });

  it('保存済みの統計設定を丸ごと返す（放置サブスクの判定日数を含む）', async () => {
    // loadStatsOptions は日境界と読了閾値しか返さないため、金額系が要る値はここから取る
    const dir = makeDataDir({ ...defaultStatsSettings, subscriptionIdleDays: 30 });
    const stats = await loadStatsSettings(dir);

    expect(stats.subscriptionIdleDays).toBe(30);
    expect(stats.dayBoundaryHour).toBe(defaultStatsSettings.dayBoundaryHour);
  });

  it('放置判定日数が保存されていなければ既定 90 日になる', async () => {
    const { subscriptionIdleDays: _omit, ...legacyStats } = defaultStatsSettings;
    const stats = await loadStatsSettings(makeDataDir(legacyStats));
    expect(stats.subscriptionIdleDays).toBe(90);
  });
});

describe('loadStatsOptions', () => {
  it('loadStatsSettings と同じ設定から日境界・読了閾値だけを取り出す', async () => {
    // 2 つの読み口で別々に既定値を持つと、同じ画面のグラフ同士で日境界が食い違う
    const dir = makeDataDir({
      ...defaultStatsSettings,
      dayBoundaryHour: 0,
      tzOffsetMinutes: 0,
      readThresholdIndex: { ...defaultStatsSettings.readThresholdIndex, manga: 3 }
    });
    const [options, stats] = await Promise.all([loadStatsOptions(dir), loadStatsSettings(dir)]);

    expect(options.dayOptions).toEqual(toDayOptions(stats));
    expect(options.readThresholds).toEqual(stats.readThresholdIndex);
    expect(options.readThresholds?.['manga']).toBe(3);
  });
});
