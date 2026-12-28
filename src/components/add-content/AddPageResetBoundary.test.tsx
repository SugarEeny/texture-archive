import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { AddPageResetBoundary } from './AddPageResetBoundary';
import { useAddPageReset } from '../../contexts/AddPageResetContext';

function Child() {
  const [text, setText] = useState('');
  const reset = useAddPageReset();
  return (
    <div>
      <input aria-label='入力' value={text} onChange={(e) => setText(e.target.value)} />
      <button onClick={reset}>リセット</button>
    </div>
  );
}

function Search() {
  return <span data-testid='search'>{useLocation().search}</span>;
}

function Probe() {
  return <span>{useAddPageReset() === undefined ? 'none' : 'some'}</span>;
}

describe('AddPageResetBoundary', () => {
  it('reset() で子の state が初期化される', async () => {
    render(
      <MemoryRouter>
        <AddPageResetBoundary>
          <Child />
        </AddPageResetBoundary>
      </MemoryRouter>
    );
    await userEvent.type(screen.getByLabelText('入力'), 'abc');
    expect(screen.getByLabelText('入力')).toHaveValue('abc');
    await userEvent.click(screen.getByRole('button', { name: 'リセット' }));
    expect(screen.getByLabelText('入力')).toHaveValue('');
  });

  it('Provider 外では useAddPageReset が undefined', () => {
    render(<Probe />);
    expect(screen.getByText('none')).toBeInTheDocument();
  });

  it('Provider 内では reset 関数を返す', () => {
    render(
      <MemoryRouter>
        <AddPageResetBoundary>
          <Probe />
        </AddPageResetBoundary>
      </MemoryRouter>
    );
    expect(screen.getByText('some')).toBeInTheDocument();
  });

  it('reset() で URL のクエリ（未取り込みの ?collected= など）も剥がす', async () => {
    render(
      <MemoryRouter initialEntries={['/contents/add/purchase?collected=12']}>
        <AddPageResetBoundary>
          <Child />
          <Search />
        </AddPageResetBoundary>
      </MemoryRouter>
    );
    expect(screen.getByTestId('search')).toHaveTextContent('?collected=12');
    await userEvent.click(screen.getByRole('button', { name: 'リセット' }));
    expect(screen.getByTestId('search')).toBeEmptyDOMElement();
  });
});
