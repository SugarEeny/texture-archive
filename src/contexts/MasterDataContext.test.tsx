import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, act } from '@testing-library/react';
import { useContext } from 'react';
import { MasterDataContext } from './MasterContext';
import { MasterDataProvider } from './MasterDataContext';

const masterDataV1 = {
  contentTypes: [],
  archiveTypes: [],
  archiveTypeAssignments: [],
  maturityRatings: [],
  creatorTypes: [],
  platforms: [],
  creatorsWithId: [{ id: 1, name: '作者A', distinguishingText: null }]
};

const masterDataV2 = {
  ...masterDataV1,
  creatorsWithId: [
    { id: 1, name: '作者A', distinguishingText: null },
    { id: 2, name: '作者B', distinguishingText: null }
  ]
};

vi.mock('../services/api', () => ({
  api: {
    getMasterData: vi.fn()
  }
}));

import { api } from '../services/api';

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.getMasterData).mockResolvedValue(masterDataV1);
});

function TestConsumer() {
  const { isLoaded, creatorsWithId, refresh } = useContext(MasterDataContext);
  return (
    <div>
      <span data-testid='loaded'>{String(isLoaded)}</span>
      <span data-testid='creatorCount'>{creatorsWithId.length}</span>
      <button onClick={() => refresh()}>リフレッシュ</button>
    </div>
  );
}

describe('MasterDataProvider', () => {
  it('マウント時に getMasterData を 1 回呼ぶ', async () => {
    render(
      <MasterDataProvider>
        <TestConsumer />
      </MasterDataProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('loaded').textContent).toBe('true');
    });

    expect(api.getMasterData).toHaveBeenCalledTimes(1);
  });

  it('フェッチ完了後にマスタデータが Context に反映される', async () => {
    render(
      <MasterDataProvider>
        <TestConsumer />
      </MasterDataProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('loaded').textContent).toBe('true');
    });

    expect(screen.getByTestId('creatorCount').textContent).toBe('1');
  });

  it('refresh() を呼ぶと getMasterData が再実行され新しいデータが反映される', async () => {
    render(
      <MasterDataProvider>
        <TestConsumer />
      </MasterDataProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('loaded').textContent).toBe('true');
    });

    vi.mocked(api.getMasterData).mockResolvedValue(masterDataV2);

    await act(async () => {
      screen.getByText('リフレッシュ').click();
    });

    await waitFor(() => {
      expect(screen.getByTestId('creatorCount').textContent).toBe('2');
    });

    expect(api.getMasterData).toHaveBeenCalledTimes(2);
  });
});
