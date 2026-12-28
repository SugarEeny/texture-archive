// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import path from 'path';
import { createDb } from '../prismaClient';
import type { AccessScope } from '../contentScope';
import { toStatDay, statDayParts, JST_OFFSET_MINUTES } from './dayBoundary';
import {
  MIN_COUNTED_ACTIVE_MS,
  aggregateSessionActivity,
  aggregateSessionBuckets,
  aggregateSessionStreak,
  aggregateSessionsByContent,
  buildSessionRanking,
  countViewedContents,
  foldSessionsByGroup,
  sumSessionUsage,
  type RankingContentRow,
  type SessionAggregateOptions,
  type SessionPeriod
} from './aggregateSessions';

// content を deleteMany するため共有 test.db は使わない（並列衝突で Prisma エラーになる）
const db = createDb(`file:${path.resolve(__dirname, '../../../prisma/test59.db')}`);

const USER = 'stats-agg-user';
const OTHER_USER = 'stats-agg-other';

const JST_4AM = { tzOffsetMinutes: JST_OFFSET_MINUTES, boundaryHour: 4 };
const OPT: SessionAggregateOptions = { dayOptions: JST_4AM };

/** JST（UTC+9）の壁時計時刻を Date へ直す。プロセス TZ に依存させないため必ずオフセットを書く */
const jst = (s: string) => new Date(`${s}+09:00`);

const AUG: SessionPeriod = {
  from: jst('2026-08-01T00:00:00'),
  to: jst('2026-09-01T00:00:00'),
  userId: null
};

interface SessionSeed {
  at: string;
  userId?: string;
  contentId?: number | null;
  rootContentId?: number | null;
  contentTypeId?: string;
  unitKind?: 'page' | 'char' | 'ms';
  activeMs?: number;
  contentMs?: number | null;
  /** 既定は「ハートビートあり」。false にすると開いただけのセッションになる */
  heartbeat?: boolean;
  units?: [number, number, number, number, number];
  maturityRatingSnapshot?: string | null;
}

async function seedSession(s: SessionSeed) {
  const startedAt = jst(s.at);
  const units = s.units ?? [0, 0, 0, 0, 0];
  return db.viewSession.create({
    data: {
      userId: s.userId ?? USER,
      contentId: s.contentId ?? null,
      rootContentId: s.rootContentId === undefined ? (s.contentId ?? null) : s.rootContentId,
      contentTypeId: s.contentTypeId ?? 'manga',
      maturityRatingSnapshot: s.maturityRatingSnapshot ?? null,
      startedAt,
      // ハートビートの有無は endedAt > startedAt で見分ける（PATCH が必ず endedAt を進めるため）
      endedAt: s.heartbeat === false ? startedAt : new Date(startedAt.getTime() + 60_000),
      activeMs: s.activeMs ?? 60_000,
      contentMs: s.contentMs ?? null,
      unitKind: s.unitKind ?? 'page',
      unitB0: units[0],
      unitB1: units[1],
      unitB2: units[2],
      unitB3: units[3],
      unitB4: units[4]
    }
  });
}

async function seedContent(over: Partial<RankingContentRow> & { title: string }): Promise<number> {
  const c = await db.content.create({
    data: {
      title: over.title,
      contentTypeId: over.contentTypeId ?? 'manga',
      maturityRatingId: over.maturityRatingId ?? null,
      deletedAt: over.deletedAt ?? null
    }
  });
  return c.id;
}

async function loadRankingRows(): Promise<Map<number, RankingContentRow>> {
  const rows = await db.content.findMany({
    select: { id: true, title: true, contentTypeId: true, deletedAt: true, maturityRatingId: true }
  });
  return new Map(rows.map((r) => [r.id, r]));
}

const scopeOf = (over: Partial<AccessScope> = {}): AccessScope => ({
  userId: USER,
  isAdmin: false,
  allowedMaturityIds: null,
  allowUnrated: true,
  ...over
});

const keyOf = (buckets: { key: string }[]) => buckets.map((b) => b.key);
const find = <T extends { key: string }>(buckets: T[], key: string): T =>
  buckets.find((b) => b.key === key)!;

const clean = async () => {
  await db.viewSession.deleteMany();
  await db.content.deleteMany();
};

const originalTz = process.env.TZ;

beforeEach(async () => {
  await clean();
  for (const id of [USER, OTHER_USER]) {
    await db.user.upsert({
      where: { id },
      create: { id, username: `fixture-${id}`, passwordHash: 'test-only', role: 'user' },
      update: {}
    });
  }
  await db.contentType.upsert({
    where: { id: 'manga' },
    update: {},
    create: { id: 'manga', name: '漫画' }
  });
  await db.contentType.upsert({
    where: { id: 'novel' },
    update: {},
    create: { id: 'novel', name: '小説' }
  });
  await db.maturityRating.upsert({
    where: { id: 'r18' },
    update: {},
    create: { id: 'r18', name: 'R18' }
  });
});

afterEach(async () => {
  process.env.TZ = originalTz;
  await clean();
});

afterAll(async () => {
  await db.$disconnect();
});

describe('aggregateSessionBuckets 時間軸', () => {
  it('日軸のキーは dayBoundary の toStatDay と一致する（境界前は前日）', async () => {
    // SQL の strftime と JS の dayBoundary が同じ日を返さないと、
    // ヒートマップとストリークだけが 1 日ずれて静かに壊れる
    const instants = ['2026-08-14T02:00:00', '2026-08-14T03:59:59', '2026-08-14T04:00:00'];
    for (const at of instants) await seedSession({ at });

    const buckets = await aggregateSessionBuckets(db, AUG, 'day', OPT);

    expect(keyOf(buckets)).toEqual(['2026-08-13', '2026-08-14']);
    for (const at of instants) {
      expect(keyOf(buckets)).toContain(toStatDay(jst(at).getTime(), JST_4AM));
    }
    expect(find(buckets, '2026-08-13').sessions).toBe(2);
  });

  it('境界時刻を変えると過去分の割り当ても変わる', async () => {
    // 生の時刻を残しているからこそ、設定変更が遡って効く
    await seedSession({ at: '2026-08-14T02:00:00' });

    const midnight = await aggregateSessionBuckets(db, AUG, 'day', {
      dayOptions: { tzOffsetMinutes: JST_OFFSET_MINUTES, boundaryHour: 0 }
    });

    expect(keyOf(midnight)).toEqual(['2026-08-14']);
  });

  it('月軸・年軸も同じ境界に従う', async () => {
    await seedSession({ at: '2026-09-01T01:00:00' });
    await seedSession({ at: '2026-09-01T05:00:00' });
    const period: SessionPeriod = {
      from: jst('2026-01-01T00:00:00'),
      to: jst('2026-12-31T23:59:59'),
      userId: null
    };

    const months = await aggregateSessionBuckets(db, period, 'month', OPT);
    const years = await aggregateSessionBuckets(db, period, 'year', OPT);

    expect(keyOf(months)).toEqual(['2026-08', '2026-09']);
    expect(keyOf(years)).toEqual(['2026']);
    expect(find(years, '2026').sessions).toBe(2);
  });

  it('曜日軸・時間帯軸には境界シフトを掛けない（実時計の値）', async () => {
    // 「深夜 2 時に読みがち」を出す軸なので、集計キーの日が前日でも hour は 2 でなければ意味がない
    const at = '2026-08-14T02:00:00';
    await seedSession({ at });
    const parts = statDayParts(jst(at).getTime(), JST_4AM);

    const hours = await aggregateSessionBuckets(db, AUG, 'hour', OPT);
    const weekdays = await aggregateSessionBuckets(db, AUG, 'weekday', OPT);
    const punch = await aggregateSessionBuckets(db, AUG, 'weekdayHour', OPT);

    expect(keyOf(hours)).toEqual(['02']);
    expect(parts.hour).toBe(2);
    expect(keyOf(weekdays)).toEqual([String(parts.weekday)]);
    expect(keyOf(punch)).toEqual([`${parts.weekday}-02`]);
    expect(parts.day).toBe('2026-08-13');
  });

  it('期間外のセッションは含めない', async () => {
    await seedSession({ at: '2026-07-31T12:00:00' });
    await seedSession({ at: '2026-08-05T12:00:00' });
    await seedSession({ at: '2026-09-05T12:00:00' });

    const buckets = await aggregateSessionBuckets(db, AUG, 'day', OPT);

    expect(keyOf(buckets)).toEqual(['2026-08-05']);
  });

  it('userId を指定すると自分の分だけ、null なら全ユーザー分を集計する', async () => {
    await seedSession({ at: '2026-08-05T12:00:00' });
    await seedSession({ at: '2026-08-05T13:00:00', userId: OTHER_USER });

    const all = await aggregateSessionBuckets(db, AUG, 'day', OPT);
    const mine = await aggregateSessionBuckets(db, { ...AUG, userId: USER }, 'day', OPT);

    expect(find(all, '2026-08-05').sessions).toBe(2);
    expect(find(mine, '2026-08-05').sessions).toBe(1);
  });

  it('プロセスの TZ を変えても同じ結果になる', async () => {
    // 本番は Docker（TZ 未設定＝UTC）、開発機は JST
    await seedSession({ at: '2026-08-14T02:00:00' });

    process.env.TZ = 'UTC';
    const asUtc = await aggregateSessionBuckets(db, AUG, 'day', OPT);
    process.env.TZ = 'America/New_York';
    const asNy = await aggregateSessionBuckets(db, AUG, 'day', OPT);

    expect(keyOf(asUtc)).toEqual(['2026-08-13']);
    expect(keyOf(asNy)).toEqual(keyOf(asUtc));
  });
});

describe('aggregateSessionBuckets 滞在バケットと閾値', () => {
  it('閾値未満の滞在は流し見として分ける', async () => {
    await seedSession({ at: '2026-08-05T12:00:00', units: [10, 3, 2, 1, 1] });

    const buckets = await aggregateSessionBuckets(db, AUG, 'day', OPT);

    // manga の既定閾値は index 1（1 秒以上）なので b0 だけが流し見
    expect(find(buckets, '2026-08-05')).toMatchObject({ readPages: 7, skimmedPages: 10 });
  });

  it('閾値は集約後の値に当てるので、設定を変えると過去分に遡って効く', async () => {
    await seedSession({ at: '2026-08-05T12:00:00', units: [10, 3, 2, 1, 1] });

    const strict = await aggregateSessionBuckets(db, AUG, 'day', {
      dayOptions: JST_4AM,
      readThresholds: { manga: 3 }
    });

    expect(find(strict, '2026-08-05')).toMatchObject({ readPages: 2, skimmedPages: 15 });
  });

  it('種別ごとに違う閾値を同じバケットの中で当てる', async () => {
    await seedSession({ at: '2026-08-05T12:00:00', units: [0, 5, 0, 0, 0] });
    await seedSession({
      at: '2026-08-05T13:00:00',
      contentTypeId: 'novel',
      unitKind: 'char',
      units: [0, 100, 200, 0, 0]
    });

    const buckets = await aggregateSessionBuckets(db, AUG, 'day', OPT);

    // manga は index 1 以上が読了 / novel は index 2 以上
    expect(find(buckets, '2026-08-05')).toMatchObject({
      readPages: 5,
      skimmedPages: 0,
      readChars: 200,
      skimmedChars: 100
    });
  });

  it('ms 種別は滞在バケットを使わず、時間だけを積む', async () => {
    await seedSession({
      at: '2026-08-05T12:00:00',
      contentTypeId: 'video',
      unitKind: 'ms',
      activeMs: 600_000,
      contentMs: 1_200_000
    });

    const buckets = await aggregateSessionBuckets(db, AUG, 'day', OPT);

    expect(find(buckets, '2026-08-05')).toMatchObject({
      activeMs: 600_000,
      contentMs: 1_200_000,
      readPages: 0,
      readChars: 0
    });
  });
});

describe('件数系の除外', () => {
  it('3 秒未満かつハートビート無しは件数から外すが、合計時間には算入する', async () => {
    // StrictMode の二重マウントや開いてすぐ閉じた分で閲覧回数が水増しされるのを防ぐ
    await seedSession({ at: '2026-08-05T12:00:00', activeMs: 1_000, heartbeat: false });
    await seedSession({ at: '2026-08-05T13:00:00', activeMs: 60_000 });

    const buckets = await aggregateSessionBuckets(db, AUG, 'day', OPT);

    expect(find(buckets, '2026-08-05')).toMatchObject({
      sessions: 2,
      countedSessions: 1,
      activeMs: 61_000
    });
  });

  it('ハートビートがあれば 3 秒未満でも件数に数える', async () => {
    await seedSession({ at: '2026-08-05T12:00:00', activeMs: 500, heartbeat: true });

    const buckets = await aggregateSessionBuckets(db, AUG, 'day', OPT);

    expect(find(buckets, '2026-08-05').countedSessions).toBe(1);
  });

  it('ハートビート無しでも閾値以上の滞在があれば数える', async () => {
    await seedSession({
      at: '2026-08-05T12:00:00',
      activeMs: MIN_COUNTED_ACTIVE_MS,
      heartbeat: false
    });

    const buckets = await aggregateSessionBuckets(db, AUG, 'day', OPT);

    expect(find(buckets, '2026-08-05').countedSessions).toBe(1);
  });
});

describe('aggregateSessionStreak', () => {
  const streakOpt = (nowIso: string): SessionAggregateOptions => ({
    dayOptions: JST_4AM,
    nowMs: jst(nowIso).getTime()
  });

  it('連続した日を数え、現在値と最長を返す', async () => {
    for (const at of [
      '2026-08-01T12:00:00',
      '2026-08-02T12:00:00',
      '2026-08-03T12:00:00',
      '2026-08-10T12:00:00',
      '2026-08-11T12:00:00'
    ]) {
      await seedSession({ at });
    }

    const streak = await aggregateSessionStreak(db, AUG, streakOpt('2026-08-11T20:00:00'));

    expect(streak).toEqual({ current: 2, longest: 3, lastDay: '2026-08-11' });
  });

  it('日をまたいだ深夜の閲覧でストリークが切れない', async () => {
    // 8/11 の深夜 2 時は境界（4 時）より前なので 8/10 の続き。暦日で切ると毎晩切れる
    await seedSession({ at: '2026-08-09T12:00:00' });
    await seedSession({ at: '2026-08-10T23:00:00' });
    await seedSession({ at: '2026-08-11T02:00:00' });

    const streak = await aggregateSessionStreak(db, AUG, streakOpt('2026-08-11T03:00:00'));

    expect(streak).toEqual({ current: 2, longest: 2, lastDay: '2026-08-10' });
  });

  it('昨日までなら現在値は続いている扱いにする', async () => {
    await seedSession({ at: '2026-08-09T12:00:00' });
    await seedSession({ at: '2026-08-10T12:00:00' });

    const streak = await aggregateSessionStreak(db, AUG, streakOpt('2026-08-11T20:00:00'));

    expect(streak.current).toBe(2);
  });

  it('2 日以上空いていれば現在値は 0（最長は残る）', async () => {
    await seedSession({ at: '2026-08-09T12:00:00' });
    await seedSession({ at: '2026-08-10T12:00:00' });

    const streak = await aggregateSessionStreak(db, AUG, streakOpt('2026-08-14T20:00:00'));

    expect(streak).toEqual({ current: 0, longest: 2, lastDay: '2026-08-10' });
  });

  it('件数から外れるセッションだけの日は数えない', async () => {
    await seedSession({ at: '2026-08-09T12:00:00' });
    await seedSession({ at: '2026-08-10T12:00:00', activeMs: 1_000, heartbeat: false });
    await seedSession({ at: '2026-08-11T12:00:00' });

    const streak = await aggregateSessionStreak(db, AUG, streakOpt('2026-08-11T20:00:00'));

    expect(streak).toEqual({ current: 1, longest: 1, lastDay: '2026-08-11' });
  });

  it('記録が無ければ 0 を返す', async () => {
    const streak = await aggregateSessionStreak(db, AUG, streakOpt('2026-08-11T20:00:00'));

    expect(streak).toEqual({ current: 0, longest: 0, lastDay: null });
  });
});

describe('aggregateSessionActivity', () => {
  it('バケット・ストリーク・合計をまとめて返す', async () => {
    const contentId = await seedContent({ title: '作品A' });
    await seedSession({ at: '2026-08-10T12:00:00', contentId, units: [1, 2, 0, 0, 0] });
    await seedSession({ at: '2026-08-11T12:00:00', contentId, units: [0, 3, 0, 0, 0] });

    const activity = await aggregateSessionActivity(db, AUG, 'day', {
      dayOptions: JST_4AM,
      nowMs: jst('2026-08-11T20:00:00').getTime()
    });

    expect(keyOf(activity.buckets)).toEqual(['2026-08-10', '2026-08-11']);
    expect(activity.streak.current).toBe(2);
    expect(activity.totals).toMatchObject({
      sessions: 2,
      countedSessions: 2,
      readPages: 5,
      skimmedPages: 1,
      viewedContents: 1
    });
  });

  it('閲覧した作品数はバリアントを親へ畳んで数える', async () => {
    const parentId = await seedContent({ title: '親' });
    const childId = await seedContent({ title: 'バリアント' });
    await seedSession({ at: '2026-08-10T12:00:00', contentId: parentId, rootContentId: parentId });
    await seedSession({ at: '2026-08-10T13:00:00', contentId: childId, rootContentId: parentId });

    expect(await countViewedContents(db, AUG)).toBe(1);
  });

  it('件数から外れるセッションしかない作品は閲覧した作品数に数えない', async () => {
    const contentId = await seedContent({ title: '開いただけ' });
    await seedSession({
      at: '2026-08-10T12:00:00',
      contentId,
      activeMs: 500,
      heartbeat: false
    });

    expect(await countViewedContents(db, AUG)).toBe(0);
  });
});

describe('aggregateSessionsByContent', () => {
  it('rootContentId で 1 行に畳む（バリアントも親へ）', async () => {
    const parentId = await seedContent({ title: '親' });
    const childId = await seedContent({ title: 'バリアント' });
    await seedSession({
      at: '2026-08-10T12:00:00',
      contentId: parentId,
      rootContentId: parentId,
      activeMs: 1_000,
      units: [0, 2, 0, 0, 0]
    });
    await seedSession({
      at: '2026-08-10T13:00:00',
      contentId: childId,
      rootContentId: parentId,
      activeMs: 2_000,
      units: [0, 3, 0, 0, 0]
    });

    const stats = await aggregateSessionsByContent(db, AUG, OPT);

    expect(stats).toHaveLength(1);
    expect(stats[0]).toMatchObject({
      rootContentId: parentId,
      activeMs: 3_000,
      sessions: 2,
      countedSessions: 2,
      readPages: 5
    });
  });

  it('合計は視聴制限に影響されない（引数に制限を受け取らない）', async () => {
    const contentId = await seedContent({ title: 'R18 作品', maturityRatingId: 'r18' });
    await seedSession({ at: '2026-08-10T12:00:00', contentId, activeMs: 5_000 });

    const stats = await aggregateSessionsByContent(db, AUG, OPT);
    const totals = sumSessionUsage(stats);

    expect(totals.activeMs).toBe(5_000);
  });
});

describe('buildSessionRanking 可視性', () => {
  async function rank(scope: AccessScope) {
    const stats = await aggregateSessionsByContent(db, AUG, OPT);
    return buildSessionRanking(stats, { contents: await loadRankingRows(), scope });
  }

  it('現存する作品はタイトル付きで返す', async () => {
    const contentId = await seedContent({ title: '作品A' });
    await seedSession({ at: '2026-08-10T12:00:00', contentId, activeMs: 5_000 });

    const ranking = await rank(scopeOf());

    expect(ranking.contents).toHaveLength(1);
    expect(ranking.contents[0]).toMatchObject({
      contentId,
      title: '作品A',
      contentTypeId: 'manga',
      activeMs: 5_000
    });
    expect(ranking.deleted.contents).toBe(0);
  });

  it('論理削除された作品はタイトルを出さず、削除済み 1 行に畳む', async () => {
    const contentId = await seedContent({ title: 'ゴミ箱の作品', deletedAt: new Date() });
    await seedSession({ at: '2026-08-10T12:00:00', contentId, activeMs: 5_000 });

    const ranking = await rank(scopeOf());

    expect(ranking.contents).toHaveLength(0);
    expect(ranking.deleted).toMatchObject({ contents: 1, activeMs: 5_000 });
  });

  it('物理削除された作品も削除済み 1 行に畳む', async () => {
    // content 行が消えても root_content_id は残る（FK が無いため）
    await seedSession({
      at: '2026-08-10T12:00:00',
      contentId: null,
      rootContentId: 9_999,
      activeMs: 5_000
    });

    const ranking = await rank(scopeOf());

    expect(ranking.contents).toHaveLength(0);
    expect(ranking.deleted).toMatchObject({ contents: 1, activeMs: 5_000 });
  });

  it('視聴制限で見えない作品は一覧から外れる', async () => {
    const visibleId = await seedContent({ title: '全年齢' });
    const hiddenId = await seedContent({ title: 'R18 作品', maturityRatingId: 'r18' });
    await seedSession({ at: '2026-08-10T12:00:00', contentId: visibleId });
    await seedSession({ at: '2026-08-10T13:00:00', contentId: hiddenId });

    const ranking = await rank(scopeOf({ allowedMaturityIds: [], allowUnrated: true }));

    expect(ranking.contents.map((c) => c.title)).toEqual(['全年齢']);
  });

  it('物理削除された制限作品はスナップショットで判定する（未設定に化けさせない）', async () => {
    // s.content?.maturityRatingId ?? null と書くと、ここが「レーティング未設定」に化けて
    // allowUnrated=true の制限ユーザーへ素通りする
    await seedSession({
      at: '2026-08-10T12:00:00',
      contentId: null,
      rootContentId: 9_999,
      maturityRatingSnapshot: 'r18',
      activeMs: 5_000
    });

    const ranking = await rank(scopeOf({ allowedMaturityIds: [], allowUnrated: true }));

    expect(ranking.deleted).toMatchObject({ contents: 0, activeMs: 0 });
  });

  it('現存する作品はスナップショットより live のレーティングを優先する', async () => {
    // 後から R18 を外した作品は見えるようになる（逆も同じ）
    const contentId = await seedContent({ title: '格下げされた作品' });
    await seedSession({ at: '2026-08-10T12:00:00', contentId, maturityRatingSnapshot: 'r18' });

    const ranking = await rank(scopeOf({ allowedMaturityIds: [], allowUnrated: true }));

    expect(ranking.contents.map((c) => c.title)).toEqual(['格下げされた作品']);
  });

  it('制限なしのユーザーには全て見える', async () => {
    const contentId = await seedContent({ title: 'R18 作品', maturityRatingId: 'r18' });
    await seedSession({ at: '2026-08-10T12:00:00', contentId });

    const ranking = await rank(scopeOf({ allowedMaturityIds: null }));

    expect(ranking.contents).toHaveLength(1);
  });
});

describe('foldSessionsByGroup 作家・タグ軸', () => {
  it('作品の消費量を所属グループへ配る', async () => {
    const a = await seedContent({ title: '作品A' });
    const b = await seedContent({ title: '作品B' });
    await seedSession({ at: '2026-08-10T12:00:00', contentId: a, activeMs: 1_000 });
    await seedSession({ at: '2026-08-10T13:00:00', contentId: b, activeMs: 3_000 });
    const stats = await aggregateSessionsByContent(db, AUG, OPT);
    const ranking = buildSessionRanking(stats, {
      contents: await loadRankingRows(),
      scope: scopeOf()
    });

    // 作品A は作家 1・2 の共作、作品B は作家 2 のみ
    const folded = foldSessionsByGroup(
      ranking.contents,
      new Map([
        [a, [1, 2]],
        [b, [2]]
      ])
    );

    expect(folded.get(1)?.activeMs).toBe(1_000);
    expect(folded.get(2)?.activeMs).toBe(4_000);
    expect(folded.get(2)?.sessions).toBe(2);
  });

  it('視聴制限で外れた作品は作家軸にも出ない', async () => {
    const hidden = await seedContent({ title: 'R18 作品', maturityRatingId: 'r18' });
    await seedSession({ at: '2026-08-10T12:00:00', contentId: hidden, activeMs: 5_000 });
    const stats = await aggregateSessionsByContent(db, AUG, OPT);
    const ranking = buildSessionRanking(stats, {
      contents: await loadRankingRows(),
      scope: scopeOf({ allowedMaturityIds: [], allowUnrated: true })
    });

    const folded = foldSessionsByGroup(ranking.contents, new Map([[hidden, [1]]]));

    expect(folded.size).toBe(0);
  });
});
