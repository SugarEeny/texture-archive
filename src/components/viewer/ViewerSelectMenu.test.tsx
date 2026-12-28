import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ViewerSelectMenu } from './ViewerSelectMenu';

describe('ViewerSelectMenu', () => {
  it('初期状態ではメニューが閉じている', () => {
    render(
      <ViewerSelectMenu trigger={<button title='trigger'>開く</button>}>
        <button>選択肢A</button>
      </ViewerSelectMenu>
    );
    expect(screen.queryByText('選択肢A')).not.toBeInTheDocument();
  });

  it('トリガークリックでメニューが開く', async () => {
    const user = userEvent.setup();
    render(
      <ViewerSelectMenu trigger={<button title='trigger'>開く</button>}>
        <button>選択肢A</button>
      </ViewerSelectMenu>
    );
    await user.click(screen.getByTitle('trigger'));
    expect(screen.getByText('選択肢A')).toBeInTheDocument();
  });

  it('バックドロップをクリックするとメニューが閉じる', async () => {
    const user = userEvent.setup();
    const { container } = render(
      <ViewerSelectMenu trigger={<button title='trigger'>開く</button>}>
        <button>選択肢A</button>
      </ViewerSelectMenu>
    );
    await user.click(screen.getByTitle('trigger'));
    expect(screen.getByText('選択肢A')).toBeInTheDocument();
    const backdrop = container.querySelector('[data-testid="vs-backdrop"]') as HTMLElement;
    await user.click(backdrop);
    expect(screen.queryByText('選択肢A')).not.toBeInTheDocument();
  });

  it('項目クリックでコールバックが呼ばれメニューが閉じる', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(
      <ViewerSelectMenu trigger={<button title='trigger'>開く</button>}>
        <button onClick={onSelect}>選択肢A</button>
      </ViewerSelectMenu>
    );
    await user.click(screen.getByTitle('trigger'));
    await user.click(screen.getByText('選択肢A'));
    expect(onSelect).toHaveBeenCalled();
    expect(screen.queryByText('選択肢A')).not.toBeInTheDocument();
  });

  it('再度トリガーをクリックするとメニューが閉じる（トグル）', async () => {
    const user = userEvent.setup();
    render(
      <ViewerSelectMenu trigger={<button title='trigger'>開く</button>}>
        <button>選択肢A</button>
      </ViewerSelectMenu>
    );
    await user.click(screen.getByTitle('trigger'));
    expect(screen.getByText('選択肢A')).toBeInTheDocument();
    await user.click(screen.getByTitle('trigger'));
    expect(screen.queryByText('選択肢A')).not.toBeInTheDocument();
  });

  // 既定値は VideoSpeedMenu が依存しているので、追加 prop で振る舞いを変えてはいけない
  it('既定は上向きに開く（placement 省略時）', async () => {
    const user = userEvent.setup();
    const { container } = render(
      <ViewerSelectMenu trigger={<button title='trigger'>開く</button>}>
        <button>選択肢A</button>
      </ViewerSelectMenu>
    );
    await user.click(screen.getByTitle('trigger'));
    expect(container.querySelector('.bottom-full')).toBeInTheDocument();
    expect(container.querySelector('.top-full')).not.toBeInTheDocument();
  });

  it("placement='down' で下向きに開く（トップバーから使う）", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <ViewerSelectMenu placement='down' trigger={<button title='trigger'>開く</button>}>
        <button>選択肢A</button>
      </ViewerSelectMenu>
    );
    await user.click(screen.getByTitle('trigger'));
    expect(container.querySelector('.top-full')).toBeInTheDocument();
    expect(container.querySelector('.bottom-full')).not.toBeInTheDocument();
  });

  it('closeOnSelect=false なら項目を押しても閉じない（続けて付け外しできる）', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(
      <ViewerSelectMenu closeOnSelect={false} trigger={<button title='trigger'>開く</button>}>
        <button onClick={onSelect}>選択肢A</button>
      </ViewerSelectMenu>
    );
    await user.click(screen.getByTitle('trigger'));
    await user.click(screen.getByText('選択肢A'));
    expect(onSelect).toHaveBeenCalled();
    expect(screen.getByText('選択肢A')).toBeInTheDocument();

    // バックドロップでは閉じられること（閉じる手段が残っている）
    await user.click(screen.getByTestId('vs-backdrop'));
    expect(screen.queryByText('選択肢A')).not.toBeInTheDocument();
  });
});
