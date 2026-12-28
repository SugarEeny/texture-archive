import { describe, it, expect } from 'vitest';
import { Info } from 'lucide-react';
import {
  resolveSettingsView,
  visibleSettingsCategories,
  type SettingsCategory
} from './settingsNavigation';

const Panel = () => null;
const VideoPanel = () => null;

const CATEGORIES: SettingsCategory[] = [
  {
    id: 'display',
    label: '表示',
    icon: Info,
    Panel,
    entries: [
      { id: 'look', label: '見た目' },
      { id: 'home', label: 'ホーム' }
    ]
  },
  {
    id: 'watch',
    label: '見る・聴く',
    icon: Info,
    entries: [
      { id: 'video', label: '動画', Panel: VideoPanel },
      { id: 'completion-lists', label: '読了リスト', Panel, adminOnly: true }
    ]
  },
  {
    id: 'secret',
    label: '管理者だけ',
    icon: Info,
    Panel,
    entries: [{ id: 'limits', label: '上限', adminOnly: true }]
  }
];

describe('visibleSettingsCategories', () => {
  it('管理者には全部を出す', () => {
    expect(visibleSettingsCategories(CATEGORIES, true)).toEqual(CATEGORIES);
  });

  it('一般ユーザーには管理者用の項目を落とし、空になったカテゴリごと出さない', () => {
    const visible = visibleSettingsCategories(CATEGORIES, false);
    expect(visible.map((c) => c.id)).toEqual(['display', 'watch']);
    expect(visible[1].entries.map((e) => e.id)).toEqual(['video']);
  });
});

describe('resolveSettingsView', () => {
  it('1 枚にまとまったカテゴリの項目は、カテゴリの画面とその中の移動先になる', () => {
    expect(resolveSettingsView(CATEGORIES, 'home')).toMatchObject({
      key: 'display',
      title: '表示',
      eyebrow: null,
      Panel,
      anchorId: 'home'
    });
  });

  it('先頭の項目は、画面の一番上を開く', () => {
    expect(resolveSettingsView(CATEGORIES, 'look').anchorId).toBeNull();
  });

  it('自分の画面を持つ項目は、項目名が題になりカテゴリ名を上に添える', () => {
    expect(resolveSettingsView(CATEGORIES, 'video')).toMatchObject({
      key: 'video',
      title: '動画',
      eyebrow: '見る・聴く',
      Panel: VideoPanel,
      anchorId: null
    });
  });

  it.each([null, 'unknown'])('場所が無い・知らない（%s）なら先頭を開く', (id) => {
    expect(resolveSettingsView(CATEGORIES, id)).toMatchObject({ key: 'display', anchorId: null });
  });

  describe('目立たせる節', () => {
    it('1 枚に並んだ節は、先頭も含めて目立たせる', () => {
      expect(resolveSettingsView(CATEGORIES, 'look').flashId).toBe('look');
      expect(resolveSettingsView(CATEGORIES, 'home').flashId).toBe('home');
    });

    // 画面の題を見れば、どこを開いたかが分かる
    it('自分の画面を持つ項目と、項目が 1 つだけのカテゴリでは目立たせない', () => {
      expect(resolveSettingsView(CATEGORIES, 'video').flashId).toBeNull();
      const single = CATEGORIES.map((c) => ({ ...c, entries: c.entries.slice(0, 1) }));
      expect(resolveSettingsView(single, 'look').flashId).toBeNull();
    });

    it.each([null, 'unknown'])('場所を選んでいない・知らない（%s）なら目立たせない', (id) => {
      expect(resolveSettingsView(CATEGORIES, id).flashId).toBeNull();
    });
  });

  // 一般ユーザーが管理者の URL を開いたときに、空の画面にしない
  it('見えない項目を指していたら先頭を開く', () => {
    const visible = visibleSettingsCategories(CATEGORIES, false);
    expect(resolveSettingsView(visible, 'completion-lists').key).toBe('display');
  });
});
