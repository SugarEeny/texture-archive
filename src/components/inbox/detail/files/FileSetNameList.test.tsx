import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FileSetNameList } from './FileSetNameList';

const names = (n: number) => Array.from({ length: n }, (_, i) => `track${i + 1}.mp3`);

describe('FileSetNameList', () => {
  it('0 件なら何も出さない', () => {
    const { container } = render(<FileSetNameList names={[]} unit='本' />);
    expect(container).toBeEmptyDOMElement();
  });

  it('5 件以下は全部出し、開閉のボタンは無い', () => {
    render(<FileSetNameList names={names(5)} unit='本' />);
    expect(screen.getAllByRole('listitem')).toHaveLength(5);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('6 件以上は 5 件まで見せ、「ほか N 本を表示」で全部開き、もう一度で畳む', async () => {
    const user = userEvent.setup();
    render(<FileSetNameList names={names(8)} unit='本' />);
    expect(screen.getAllByRole('listitem')).toHaveLength(5);

    await user.click(screen.getByRole('button', { name: 'ほか 3 本を表示' }));
    expect(screen.getAllByRole('listitem')).toHaveLength(8);

    await user.click(screen.getByRole('button', { name: '折りたたむ' }));
    expect(screen.getAllByRole('listitem')).toHaveLength(5);
  });

  it('単位は呼び出し側の unit', () => {
    render(<FileSetNameList names={names(7)} unit='件' />);
    expect(screen.getByRole('button', { name: 'ほか 2 件を表示' })).toBeInTheDocument();
  });
});
