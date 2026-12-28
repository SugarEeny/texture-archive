import { describe, expect, it } from 'vitest';
import { applySettingsLabel } from './applySettingsLabel';
import { ALL_FIELDS } from '../../services/api/inboxApplyApi';

describe('applySettingsLabel', () => {
  it('プラットフォーム未指定・全項目 ON・補完のみ・バックアップ済みの既定を1行で組む', () => {
    expect(
      applySettingsLabel({ platform: '', fields: ALL_FIELDS, overwrite: false, backup: true })
    ).toBe('設定: すべてのプラットフォーム · 全項目 · 空欄の補完のみ · バックアップ済み');
  });

  it('プラットフォーム指定があれば、その名前をそのまま出す', () => {
    expect(
      applySettingsLabel({
        platform: 'サイトA',
        fields: ALL_FIELDS,
        overwrite: false,
        backup: true
      })
    ).toContain('サイトA');
  });

  it('項目が一部 OFF なら「項目 N / 13」のように数で出す', () => {
    const fields = {
      ...ALL_FIELDS,
      title: false,
      url: false,
      description: false,
      thumbnail: false
    };
    expect(applySettingsLabel({ platform: '', fields, overwrite: false, backup: true })).toContain(
      '項目 9 / 13'
    );
  });

  it('上書きモードは「既にある値も置き換える」、バックアップなしは「バックアップなし」', () => {
    expect(
      applySettingsLabel({ platform: '', fields: ALL_FIELDS, overwrite: true, backup: false })
    ).toBe('設定: すべてのプラットフォーム · 全項目 · 既にある値も置き換える · バックアップなし');
  });
});
