import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MergeNameChoice } from './MergeNameChoice';

function renderChoice(overrides: Partial<Parameters<typeof MergeNameChoice>[0]> = {}) {
  const setKeepName = vi.fn();
  render(
    <MergeNameChoice
      kind='creator'
      fromName='やまだ太郎'
      showNameChoice
      keepName='to'
      setKeepName={setKeepName}
      selectedCandidate={{ id: 2, name: '山田太郎', usageCount: 0, aliases: [] }}
      {...overrides}
    />
  );
  return { setKeepName };
}

describe('MergeNameChoice', () => {
  it('showNameChoice が false なら何も描画しない', () => {
    const { container } = render(
      <MergeNameChoice
        kind='creator'
        fromName='やまだ太郎'
        showNameChoice={false}
        keepName='to'
        setKeepName={vi.fn()}
        selectedCandidate={{ id: 2, name: '山田太郎', usageCount: 0, aliases: [] }}
      />
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('相手が未選択（selectedCandidate が null）なら何も描画しない', () => {
    const { container } = render(
      <MergeNameChoice
        kind='creator'
        fromName='やまだ太郎'
        showNameChoice={false}
        keepName='to'
        setKeepName={vi.fn()}
        selectedCandidate={null}
      />
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('見出しはクリエイター/出版社が「名前」、シリーズだけ「タイトル」', () => {
    renderChoice();
    expect(screen.getByText('どちらの名前を正にするか')).toBeInTheDocument();
  });

  it('シリーズはタイトルと呼ぶ', () => {
    renderChoice({ kind: 'series' });
    expect(screen.getByText('どちらのタイトルを正にするか')).toBeInTheDocument();
  });

  it('既定は残す相手（to）の名前で、補足に「このまま残す」が付く', () => {
    renderChoice();
    expect(screen.getByRole('radio', { name: /山田太郎/, checked: true })).toBeInTheDocument();
    expect(screen.getByText('（このまま残す）')).toBeInTheDocument();
  });

  it('もう一方は from の名前で、補足に「こちらを正式名にする」が付く', () => {
    renderChoice();
    expect(screen.getByRole('radio', { name: /やまだ太郎/, checked: false })).toBeInTheDocument();
    expect(screen.getByText('（こちらを正式名にする）')).toBeInTheDocument();
  });

  it('シリーズは「正式タイトルにする」と呼ぶ', () => {
    renderChoice({ kind: 'series' });
    expect(screen.getByText('（こちらを正式タイトルにする）')).toBeInTheDocument();
  });

  it('from 側のラジオを選ぶと setKeepName("from") が呼ばれる', async () => {
    const { setKeepName } = renderChoice();
    await userEvent.click(screen.getByRole('radio', { name: /やまだ太郎/ }));
    expect(setKeepName).toHaveBeenCalledWith('from');
  });

  it('keepName="from" のときは from 側が選択されている', () => {
    renderChoice({ keepName: 'from' });
    expect(screen.getByRole('radio', { name: /やまだ太郎/, checked: true })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /山田太郎/, checked: false })).toBeInTheDocument();
  });
});
