import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { RemoteTaskRow } from './RemoteTaskRow';
import { createMockUploadTask } from '../../test-utils/mockUploadTask';
import type { UploadTaskDto } from '../../../server/helpers/uploadTasks/uploadTaskTypes';

function setup(task: UploadTaskDto, stale: boolean, minutesAgo: number, showUser = true) {
  render(
    <MemoryRouter>
      <ul>
        <RemoteTaskRow task={task} stale={stale} minutesAgo={minutesAgo} showUser={showUser} />
      </ul>
    </MemoryRouter>
  );
}

describe('RemoteTaskRow', () => {
  it('操作ボタンが無く、別の端末で送信中と進捗（DTO の progress）を出す', () => {
    setup(createMockUploadTask({ status: 'uploading', progress: 64 }), false, 1);
    expect(screen.getByText('別の端末で送信中（1 分前に更新）')).toBeInTheDocument();
    expect(screen.getByTestId('task-status-label')).toHaveTextContent('送信中 64%');
    expect(screen.queryByRole('button', { name: '取り消し' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '一時停止' })).not.toBeInTheDocument();
  });

  it('応答なしは warning で出す', () => {
    setup(createMockUploadTask({ status: 'uploading' }), true, 5);
    expect(screen.getByText('応答なし（5 分前に更新）')).toHaveClass('text-warning');
    expect(screen.getByTestId('task-status-label')).toHaveTextContent('応答なし');
  });

  it('内訳（DTO の slots）を開ける。ユーザー名 tag も出す', () => {
    setup(
      createMockUploadTask({
        slots: [
          { type: 'main', label: null, files: [{ name: 'x.zip', size: 10 }], omittedCount: 0 }
        ]
      }),
      false,
      0
    );
    expect(screen.getByText('alice')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '内訳を開く' })).toBeInTheDocument();
  });
});
