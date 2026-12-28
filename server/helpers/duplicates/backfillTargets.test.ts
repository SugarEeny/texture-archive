import { describe, it, expect } from 'vitest';
import {
  BACKFILL_KIND_ORDER,
  countByKind,
  selectBackfillTargets,
  type BackfillCandidate
} from './backfillTargets';

const c = (id: number, contentTypeId: string, title = `作品${id}`): BackfillCandidate => ({
  id,
  title,
  contentTypeId
});

describe('selectBackfillTargets', () => {
  it('コンテンツ種別から指紋の種別を決める', () => {
    const got = selectBackfillTargets([c(1, 'manga'), c(2, 'video'), c(3, 'audio')]);
    expect(got.map((t) => [t.id, t.kind])).toEqual([
      [1, 'image'],
      [3, 'audio'],
      [2, 'video']
    ]);
  });

  // 落とさないと「押しても減らない未計算件数」になる（版だけ立てて戻る種別）
  it('指紋を取れない種別は母集団から外す', () => {
    const got = selectBackfillTargets([c(1, 'game'), c(2, 'novel'), c(3, 'manga')]);
    expect(got.map((t) => t.id)).toEqual([3]);
  });

  it('知らない種別も外す', () => {
    expect(selectBackfillTargets([c(1, 'hologram')])).toEqual([]);
  });

  // 速いものから終わらせると、早い段階で重複候補が出始める
  it('安い種別から順に並べる', () => {
    const got = selectBackfillTargets([c(1, 'video'), c(2, 'audio'), c(3, 'manga'), c(4, 'video')]);
    expect(got.map((t) => t.kind)).toEqual(['image', 'audio', 'video', 'video']);
  });

  it('種別内では入力の順序（id 昇順）を保つ', () => {
    const got = selectBackfillTargets([c(5, 'manga'), c(2, 'manga'), c(9, 'manga')]);
    expect(got.map((t) => t.id)).toEqual([5, 2, 9]);
  });

  it('種別を絞れる', () => {
    const got = selectBackfillTargets([c(1, 'manga'), c(2, 'video'), c(3, 'audio')], {
      kinds: ['video', 'audio']
    });
    expect(got.map((t) => t.kind)).toEqual(['audio', 'video']);
  });

  it('種別を空で絞ると何も選ばない', () => {
    expect(selectBackfillTargets([c(1, 'manga')], { kinds: [] })).toEqual([]);
  });

  it('上限は種別の順に効く（安い種別が先に埋まる）', () => {
    const got = selectBackfillTargets([c(1, 'video'), c(2, 'manga'), c(3, 'manga')], { limit: 2 });
    expect(got.map((t) => t.id)).toEqual([2, 3]);
  });

  it('候補が空なら空', () => {
    expect(selectBackfillTargets([])).toEqual([]);
  });

  it('タイトルを持ち回る（失敗の記録に要る）', () => {
    const got = selectBackfillTargets([c(1, 'manga', '灰色のメモ')]);
    expect(got[0].title).toBe('灰色のメモ');
  });
});

describe('countByKind', () => {
  it('種別ごとに数える', () => {
    const targets = selectBackfillTargets([
      c(1, 'manga'),
      c(2, 'cg'),
      c(3, 'video'),
      c(4, 'voice')
    ]);
    expect(countByKind(targets)).toEqual({ image: 2, video: 1, audio: 1 });
  });

  it('空でも全種別のキーを返す（画面が 0 件を出せる）', () => {
    expect(countByKind([])).toEqual({ image: 0, video: 0, audio: 0 });
  });
});

describe('BACKFILL_KIND_ORDER', () => {
  it('全種別を 1 度ずつ含む', () => {
    expect([...BACKFILL_KIND_ORDER].sort()).toEqual(['audio', 'image', 'video']);
  });
});
