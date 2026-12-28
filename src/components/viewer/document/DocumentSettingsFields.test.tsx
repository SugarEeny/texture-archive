import { render, screen, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_DOCUMENT_VIEWER_SETTINGS,
  type DocumentViewerSettings
} from '../../../utils/document/viewerSettings';
import { DocumentSettingsFields } from './DocumentSettingsFields';

async function renderFields(
  settings: Partial<DocumentViewerSettings> = {},
  onChange = vi.fn(),
  canSpread = true
) {
  await act(async () => {
    render(
      <DocumentSettingsFields
        settings={{ ...DEFAULT_DOCUMENT_VIEWER_SETTINGS, ...settings }}
        onChange={onChange}
        canSpread={canSpread}
      />
    );
  });
  return onChange;
}

describe('DocumentSettingsFields 本文レイアウト', () => {
  it('単ページ / 見開き を選べる', async () => {
    const onChange = await renderFields();
    const user = userEvent.setup();
    expect(screen.getByText('本文レイアウト')).toBeInTheDocument();
    await user.click(screen.getByText('見開き'));
    expect(onChange).toHaveBeenCalledWith({ layout: 'spread' });
  });

  // 画像ビューアの「縦読み時は利用できません」と同じ形。見開きはページ送り方式でしか成立しない
  it('連続スクロールでは見開きを選べない', async () => {
    await renderFields({ pageMode: 'scroll' });
    expect(screen.getByRole('radio', { name: /見開き/ })).toBeDisabled();
    expect(screen.getByText(/連続スクロール/)).toBeInTheDocument();
  });

  // 小説は文字サイズ固定なので、画像ビューアと違い小画面の見開きを拡大縮小で救えない
  it('画面が小さい / 縦長のときは見開きを選べない', async () => {
    await renderFields({}, vi.fn(), false);
    expect(screen.getByRole('radio', { name: /見開き/ })).toBeDisabled();
    expect(screen.getByText(/横長/)).toBeInTheDocument();
  });

  it('条件を満たせば見開きを選べる', async () => {
    await renderFields({}, vi.fn(), true);
    expect(screen.getByRole('radio', { name: /見開き/ })).not.toBeDisabled();
  });
});

describe('DocumentSettingsFields 見開きの区切り線', () => {
  it('見開きのとき切り替えられる', async () => {
    const onChange = await renderFields({ layout: 'spread' });
    const user = userEvent.setup();
    await user.click(screen.getByRole('switch', { name: '見開きの区切り線' }));
    expect(onChange).toHaveBeenCalledWith({ spreadDivider: false });
  });

  it('単ページのときは無効（効く場面が無い）', async () => {
    await renderFields({ layout: 'single' });
    expect(screen.getByRole('switch', { name: '見開きの区切り線' })).toBeDisabled();
  });
});
