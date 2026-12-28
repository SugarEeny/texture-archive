import { describe, it, expect } from 'vitest';
import { searchSettings, splitByMatch } from './settingsSearch';
import { SETTINGS_CATEGORIES } from './settingsCategories';
import { visibleSettingsCategories } from './settingsNavigation';

const admin = SETTINGS_CATEGORIES;
const user = visibleSettingsCategories(SETTINGS_CATEGORIES, false);
const labels = (query: string, isAdmin = true) =>
  searchSettings(isAdmin ? admin : user, query, isAdmin).map((r) => r.label);

describe('searchSettings', () => {
  it('項目名から探し、場所を「カテゴリ › 項目」で返す', () => {
    expect(searchSettings(admin, '配色', true)).toEqual([
      expect.objectContaining({ entryId: 'look', label: '配色', path: ['表示', '見た目'] })
    ]);
  });

  it('説明文と選択肢からも探す', () => {
    expect(labels('ミニプレイヤー')).toEqual(['viewer離脱時（PiP未使用時）']);
    expect(labels('ダーク')).toEqual(['明るさ']);
  });

  it('見出しとカテゴリ名からも探す', () => {
    expect(labels('拡大表示')).toContain('拡大時の補間');
    expect(labels('新着バッジ')).toContain('基準日');
  });

  it('ひらがな / カタカナ、大文字 / 小文字を区別しない', () => {
    expect(labels('あっぷろーど')).toEqual(labels('アップロード'));
    expect(labels('psd')).toEqual(['PSD ファイルを常に表示する']);
  });

  it('空白で区切った言葉はすべて含むものだけを返す', () => {
    expect(labels('動画 音量')).toEqual(['音量の維持範囲']);
    expect(labels('動画　音量')).toEqual(['音量の維持範囲']);
  });

  it('空・空白だけなら何も返さない', () => {
    expect(labels('  ')).toEqual([]);
  });

  it('一般ユーザーには管理者用の項目を出さない', () => {
    expect(labels('1ファイルの上限', false)).toEqual([]);
    // 全員に見える「動画」の中の、管理者用の節
    expect(labels('コーデック', true)).toEqual(['トランスコード優先コーデック']);
    expect(labels('コーデック', false)).toEqual([]);
  });

  it('カテゴリ名と項目名が同じ場所は 1 つにまとめる', () => {
    expect(searchSettings(admin, 'ソースコード', true)[0].path).toEqual(['このアプリについて']);
  });
});

describe('splitByMatch', () => {
  it('一致した部分を分ける（かなの違いがあっても元の表記のまま）', () => {
    expect(splitByMatch('アップロード方式', 'あっぷろーど')).toEqual([
      { text: 'アップロード', match: true },
      { text: '方式', match: false }
    ]);
  });

  it('途中・複数の一致も分ける', () => {
    expect(splitByMatch('既定の画質', '定 質')).toEqual([
      { text: '既', match: false },
      { text: '定', match: true },
      { text: 'の画', match: false },
      { text: '質', match: true }
    ]);
  });

  it('一致が無ければそのまま返す', () => {
    expect(splitByMatch('配色', 'ダーク')).toEqual([{ text: '配色', match: false }]);
  });
});
