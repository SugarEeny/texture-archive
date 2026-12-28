import { describe, it, expect } from 'vitest';
import { VIEW_ICON_KEYS, VIEW_ICON_LABEL, DEFAULT_VIEW_ICON, getViewIcon } from './viewIcons';

describe('viewIcons', () => {
  it('プリセットのキーは全てアイコンと日本語ラベルに解決する', () => {
    for (const key of VIEW_ICON_KEYS) {
      expect(getViewIcon(key)).toBeTypeOf('object');
      expect(VIEW_ICON_LABEL[key]).toBeTruthy();
    }
  });

  it('既定キーもプリセットに含まれる（選択 UI から外れない）', () => {
    expect(VIEW_ICON_KEYS).toContain(DEFAULT_VIEW_ICON);
  });

  // プリセットから外したアイコンを持つ古い設定を読んでも壊れないこと
  it('未知のキーと空文字は既定アイコンへフォールバックする', () => {
    expect(getViewIcon('no-such-icon')).toBe(getViewIcon(DEFAULT_VIEW_ICON));
    expect(getViewIcon('')).toBe(getViewIcon(DEFAULT_VIEW_ICON));
  });
});
