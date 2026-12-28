import { describe, it, expect, vi } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SettingSwitchRow } from './SettingSwitchRow';

describe('SettingSwitchRow', () => {
  it('ラベル・説明を表示し、切替で onChange が呼ばれる', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    await act(async () => {
      render(
        <SettingSwitchRow label='ルビ表示' description='補足テキスト' checked onChange={onChange} />
      );
    });
    expect(screen.getByText('ルビ表示')).toBeInTheDocument();
    expect(screen.getByText('補足テキスト')).toBeInTheDocument();
    await user.click(screen.getByRole('switch'));
    expect(onChange).toHaveBeenCalledWith(false);
  });

  // ChoiceCardGroup と対称の API（画像ビューアの「縦読み時は利用できません」と同じ形）
  it('disabled のときスイッチが無効化され disabledNote を表示する', async () => {
    const onChange = vi.fn();
    await act(async () => {
      render(
        <SettingSwitchRow
          label='見開きの区切り線'
          checked
          onChange={onChange}
          disabled
          disabledNote='見開き表示のときだけ使えます'
        />
      );
    });
    expect(screen.getByRole('switch')).toBeDisabled();
    expect(screen.getByText('見開き表示のときだけ使えます')).toBeInTheDocument();
  });

  it('disabled のとき description ではなく disabledNote を出す', async () => {
    await act(async () => {
      render(
        <SettingSwitchRow
          label='見開きの区切り線'
          description='通常の説明'
          checked
          onChange={vi.fn()}
          disabled
          disabledNote='理由'
        />
      );
    });
    expect(screen.getByText('理由')).toBeInTheDocument();
    expect(screen.queryByText('通常の説明')).toBeNull();
  });
});
