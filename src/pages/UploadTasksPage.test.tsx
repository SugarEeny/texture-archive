import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

vi.mock('../services/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/api')>();
  return { ...actual, api: { ...actual.api, getUsers: vi.fn() } };
});
vi.mock('../services/api/uploadTasksApi', () => ({
  uploadTasksApi: {
    listUploadTasks: vi.fn(),
    createUploadTask: vi.fn(),
    postUploadTaskEvent: vi.fn()
  }
}));
const mockUseAuth = vi.fn();
vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => mockUseAuth()
}));

import { api } from '../services/api';
import { uploadTasksApi } from '../services/api/uploadTasksApi';
import type { ManagedUser } from '../services/api/usersApi';
import {
  UploadQueueContext,
  type UploadJob,
  type UploadQueueContextType
} from '../contexts/UploadQueueContext';
import UploadTasksPage from './UploadTasksPage';

const getUsers = vi.mocked(api.getUsers);
const listUploadTasks = vi.mocked(uploadTasksApi.listUploadTasks);

const EMPTY = {
  tasks: [],
  nextCursor: null,
  counts: { all: 0, completed: 0, failed: 0, cancelled: 0 },
  total: 0
};

function managed(id: string, username: string): ManagedUser {
  return {
    id,
    username,
    role: 'admin',
    disabledAt: null,
    maturityAllows: [],
    allowUnratedContent: true,
    createdAt: '',
    updatedAt: ''
  };
}

const localJob: UploadJob = {
  id: 'job-1',
  contentId: 1,
  contentTitle: 'このブラウザで送信中の作品',
  fileSlots: [],
  contentTypeId: null,
  mode: 'create',
  status: 'uploading',
  progress: 42,
  error: null,
  createdAt: new Date()
};

function queue(jobs: UploadJob[]): UploadQueueContextType {
  return {
    jobs,
    enqueueUpload: vi.fn(),
    attachFilesToJob: vi.fn(),
    retryJob: vi.fn(),
    dismissJob: vi.fn(),
    pauseJob: vi.fn(),
    resumeJob: vi.fn(),
    cancelJob: vi.fn().mockResolvedValue(undefined)
  };
}

function setup(role: 'admin' | 'user', jobs: UploadJob[] = [localJob]) {
  mockUseAuth.mockReturnValue({
    user: { id: 'me', username: 'alice', role },
    isAdmin: role === 'admin'
  });
  render(
    <MemoryRouter>
      <UploadQueueContext.Provider value={queue(jobs)}>
        <UploadTasksPage />
      </UploadQueueContext.Provider>
    </MemoryRouter>
  );
}

beforeEach(() => {
  getUsers.mockReset();
  listUploadTasks.mockReset();
  listUploadTasks.mockResolvedValue(EMPTY);
  getUsers.mockResolvedValue([managed('me', 'alice'), managed('u2', 'bob')]);
});

describe('UploadTasksPage', () => {
  it('進行中と履歴を 1 画面に出し、このブラウザのジョブを上に出す', async () => {
    setup('admin');
    expect(screen.getByRole('heading', { name: 'アップロードタスク' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: '進行中・要対応' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: '履歴' })).toBeInTheDocument();
    expect(screen.getByText('このブラウザで送信中の作品')).toBeInTheDocument();
    await waitFor(() =>
      expect(listUploadTasks).toHaveBeenCalledWith(expect.objectContaining({ scope: 'history' }))
    );
  });

  it('一般ユーザーにはユーザーの絞り込みを出さない', async () => {
    setup('user');
    await waitFor(() => expect(listUploadTasks).toHaveBeenCalled());
    expect(screen.queryByRole('combobox', { name: 'ユーザー' })).not.toBeInTheDocument();
  });

  it('admin が他人を選ぶと、このブラウザ（自分）のジョブを隠し、そのユーザーで取り直す', async () => {
    setup('admin');
    await userEvent.click(screen.getByRole('combobox', { name: 'ユーザー' }));
    await userEvent.click(await screen.findByRole('option', { name: 'bob' }));

    expect(screen.queryByText('このブラウザで送信中の作品')).not.toBeInTheDocument();
    await waitFor(() => {
      expect(listUploadTasks).toHaveBeenCalledWith(
        expect.objectContaining({ scope: 'active', userId: 'u2' })
      );
      expect(listUploadTasks).toHaveBeenCalledWith(
        expect.objectContaining({ scope: 'history', userId: 'u2' })
      );
    });
  });

  it('admin が自分を選んでいる間は、このブラウザのジョブを出したまま', async () => {
    setup('admin');
    await userEvent.click(screen.getByRole('combobox', { name: 'ユーザー' }));
    await userEvent.click(await screen.findByRole('option', { name: 'alice' }));
    expect(screen.getByText('このブラウザで送信中の作品')).toBeInTheDocument();
  });
});
