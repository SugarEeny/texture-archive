import { describe, it, expect } from 'vitest';
import type { RelationWork } from '../types/contentRelation';
import {
  continueActionLabel,
  relatedMenuEntries,
  relatedProgressLabel,
  relatedWorkTarget,
  toNextWorkEntry
} from './relatedWorks';

const work: RelationWork = {
  id: 7,
  title: '相手',
  thumbnailUrl: null,
  contentTypeId: 'manga',
  platformName: null,
  volNumber: 2,
  progressPercent: 0,
  isCompleted: false,
  uploadState: null
};

describe('relatedWorkTarget', () => {
  it('対応形式はビューアーを履歴の置き換えで開く', () => {
    expect(relatedWorkTarget(work)).toEqual({ to: '/contents/7/view', replace: true });
  });

  it('アップロード処理中と非対応形式は詳細へ積む', () => {
    const detail = { to: '/contents/7', replace: false };
    expect(relatedWorkTarget({ ...work, uploadState: 'uploading' as never })).toEqual(detail);
    expect(relatedWorkTarget({ ...work, contentTypeId: 'files' })).toEqual(detail);
  });
});

describe('toNextWorkEntry', () => {
  it('シリーズの次の巻は見出しと巻数を持つ', () => {
    expect(toNextWorkEntry({ source: 'series', work })).toMatchObject({
      label: 'シリーズの次の巻',
      volumeLabel: '第2巻',
      relation: { role: 'sequel', work }
    });
  });

  it('手で付けた続きは関連付けをそのまま使う', () => {
    const relation = { id: 1, role: 'sequel' as const, note: 'メモ', work, external: null };
    expect(toNextWorkEntry({ source: 'relation', relation })).toEqual({
      label: '続き',
      volumeLabel: null,
      relation
    });
  });
});

describe('表示の文言', () => {
  it('進捗は 未読 / N% / 読了', () => {
    expect(relatedProgressLabel(work)).toBe('未読');
    expect(relatedProgressLabel({ ...work, progressPercent: 45 })).toBe('45%');
    expect(relatedProgressLabel({ progressPercent: 100, isCompleted: true })).toBe('読了');
  });

  it('動画・音声は再生、ほかは読む', () => {
    expect(continueActionLabel('video')).toBe('続きを再生');
    expect(continueActionLabel('voice')).toBe('続きを再生');
    expect(continueActionLabel('novel')).toBe('続きを読む');
  });
});

describe('relatedMenuEntries', () => {
  const external = { title: '完全版', url: 'https://example.com/a', host: 'example.com' };

  it('関連付けは役割の呼び名と、メモ・種別と進捗・未所持のいずれかの行を持つ', () => {
    const entries = relatedMenuEntries(
      [
        { id: 1, role: 'illustration', note: '第 3 章の場面', work, external: null },
        { id: 2, role: 'related', note: null, work, external: null },
        { id: 3, role: 'full', note: null, work: null, external }
      ],
      null
    );
    expect(entries.map((e) => [e.label, e.detail])).toEqual([
      ['挿絵', '第 3 章の場面'],
      ['関連', '画像 · 未読'],
      ['完全版', '未所持 · example.com']
    ]);
  });

  it('シリーズの次の巻だけでも 1 件になる', () => {
    expect(relatedMenuEntries([], { source: 'series', work })).toMatchObject([
      { label: 'シリーズの次の巻', detail: '第2巻' }
    ]);
  });

  it('手で付けた続きは二重に足さない', () => {
    const relation = { id: 1, role: 'sequel' as const, note: null, work, external: null };
    expect(relatedMenuEntries([relation], { source: 'relation', relation })).toHaveLength(1);
  });
});
