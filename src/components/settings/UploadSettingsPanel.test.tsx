import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { UploadSettingsPanel } from './UploadSettingsPanel';

vi.mock('../../contexts/AuthContext');
// 自分のテストがある節は、欄の取り違えを避けるためスタブにする
vi.mock('./HashSettingsSection', () => ({ HashSettingsSection: () => <div>HASHES</div> }));
vi.mock('../../services/uploadSettingsApi', () => ({
  getUploadSettings: vi.fn(),
  putUploadSettings: vi.fn()
}));

vi.mock('../../services/imageImportSettingsApi', () => ({
  getImageImportSettings: vi.fn().mockResolvedValue({
    icon: { resize: { enabled: false, maxSize: 512 }, webp: { enabled: false, quality: 80 } },
    banner: { resize: { enabled: false, maxSize: 1600 }, webp: { enabled: false, quality: 80 } }
  }),
  putImageImportSettings: vi.fn()
}));

import {
  getUploadSettings,
  putUploadSettings,
  type UploadsSettings
} from '../../services/uploadSettingsApi';

import { useAuth } from '../../contexts/AuthContext';

const setRole = (role: 'admin' | 'user') => {
  vi.mocked(useAuth).mockReturnValue({
    user: { id: 'u1', username: 'x', role },
    isAdmin: role === 'admin',
    loading: false,
    needsSetup: false,
    login: vi.fn(),
    logout: vi.fn(),
    completeSetup: vi.fn()
  });
};

const GB = 1024 * 1024 * 1024;
const defaults: UploadsSettings = {
  maxFileBytes: 50 * GB,
  diskReserveBytes: 1 * GB,
  inboxFilesTotalBytes: 64 * GB,
  inboxMainKindOrder: ['images', 'video', 'audio', 'text', 'other'],
  inboxVariantContentTypes: { images: 'cg', audio: 'voice' },
  taskHistoryRetentionDays: 365
};

beforeEach(() => {
  vi.clearAllMocks();
  setRole('admin');
  vi.mocked(getUploadSettings).mockResolvedValue(structuredClone(defaults));
  vi.mocked(putUploadSettings).mockImplementation(async (s) => structuredClone(s));
});

async function setField(label: string, next: string) {
  const input = await screen.findByRole('textbox', { name: label });
  await userEvent.clear(input);
  if (next !== '') await userEvent.type(input, next);
  await userEvent.tab();
  return input;
}

describe('UploadSettingsPanel', () => {
  it('一般ユーザーには送り方だけを出し、サーバーの設定は取りにいかない', () => {
    setRole('user');
    render(<UploadSettingsPanel />);
    expect(screen.getByRole('heading', { name: '送り方' })).toBeInTheDocument();
    expect(screen.getAllByRole('heading')).toHaveLength(1);
    expect(getUploadSettings).not.toHaveBeenCalled();
  });

  it('現在値を GB（小数1桁）で表示する', async () => {
    render(<UploadSettingsPanel />);
    expect(await screen.findByRole('textbox', { name: '1ファイルの上限' })).toHaveValue('50.0');
    expect(screen.getByRole('textbox', { name: 'ディスクの予備' })).toHaveValue('1.0');
    expect(screen.getByRole('textbox', { name: '作品ファイル全体の上限' })).toHaveValue('64.0');
  });

  it('作品ファイル全体の上限の変更が、他の項目を保ったまま丸ごと PUT される', async () => {
    render(<UploadSettingsPanel />);
    await setField('作品ファイル全体の上限', '100');
    await waitFor(() =>
      expect(putUploadSettings).toHaveBeenCalledWith({
        maxFileBytes: 50 * GB,
        diskReserveBytes: 1 * GB,
        inboxFilesTotalBytes: 100 * GB,
        inboxMainKindOrder: defaults.inboxMainKindOrder,
        inboxVariantContentTypes: defaults.inboxVariantContentTypes,
        taskHistoryRetentionDays: 365
      })
    );
    expect(await screen.findByRole('textbox', { name: '作品ファイル全体の上限' })).toHaveValue(
      '100.0'
    );
  });

  it('履歴の保持日数を表示し、確定で他の項目を保ったまま PUT する', async () => {
    render(<UploadSettingsPanel />);
    expect(await screen.findByRole('textbox', { name: 'アップロード履歴の保持日数' })).toHaveValue(
      '365'
    );
    expect(screen.getByText(/終わってからこの日数を過ぎた履歴は消します/)).toBeInTheDocument();
    await setField('アップロード履歴の保持日数', '90');
    await waitFor(() =>
      expect(putUploadSettings).toHaveBeenCalledWith({
        ...defaults,
        taskHistoryRetentionDays: 90
      })
    );
  });

  it.each(['0', '3651', '1.5', 'abc'])(
    '保持日数の範囲外・非整数（%s）は保存せず元の値へ戻す',
    async (bad) => {
      render(<UploadSettingsPanel />);
      const input = await setField('アップロード履歴の保持日数', bad);
      expect(putUploadSettings).not.toHaveBeenCalled();
      expect(input).toHaveValue('365');
      expect(screen.getByText(/1〜3650 の整数/)).toBeInTheDocument();
    }
  );

  it('説明文を表示する', async () => {
    render(<UploadSettingsPanel />);
    await screen.findByRole('textbox', { name: '1ファイルの上限' });
    expect(screen.getByText(/アップロードの開始時に断ります/)).toBeInTheDocument();
    expect(screen.getByText(/cbz にまとめる/)).toBeInTheDocument();
  });

  it('確定（blur）で GB をバイトへ変換して丸ごと PUT する', async () => {
    render(<UploadSettingsPanel />);
    await setField('1ファイルの上限', '10');
    await waitFor(() =>
      expect(putUploadSettings).toHaveBeenCalledWith({
        maxFileBytes: 10 * GB,
        diskReserveBytes: 1 * GB,
        inboxFilesTotalBytes: 64 * GB,
        inboxMainKindOrder: defaults.inboxMainKindOrder,
        inboxVariantContentTypes: defaults.inboxVariantContentTypes,
        taskHistoryRetentionDays: 365
      })
    );
    // 保存成功で settings（valueBytes）が更新され、行は key 変化で作り直される
    // （効果内 setState で prop 変化に追従する代わりの構成）ため、要素は取り直す
    expect(await screen.findByRole('textbox', { name: '1ファイルの上限' })).toHaveValue('10.0');
  });

  it('Enter でも確定する', async () => {
    render(<UploadSettingsPanel />);
    const input = await screen.findByRole('textbox', { name: 'ディスクの予備' });
    await userEvent.clear(input);
    await userEvent.type(input, '2.5{Enter}');
    await waitFor(() =>
      expect(putUploadSettings).toHaveBeenCalledWith({
        maxFileBytes: 50 * GB,
        diskReserveBytes: Math.round(2.5 * GB),
        inboxFilesTotalBytes: 64 * GB,
        inboxMainKindOrder: defaults.inboxMainKindOrder,
        inboxVariantContentTypes: defaults.inboxVariantContentTypes,
        taskHistoryRetentionDays: 365
      })
    );
  });

  it('数値でない入力は保存せず元の値へ戻す', async () => {
    render(<UploadSettingsPanel />);
    const input = await setField('1ファイルの上限', 'abc');
    expect(putUploadSettings).not.toHaveBeenCalled();
    expect(input).toHaveValue('50.0');
    expect(screen.getByText(/1 MiB.*1 TiB/)).toBeInTheDocument();
  });

  it('範囲外（1 TiB 超）の入力は保存せず元の値へ戻す', async () => {
    render(<UploadSettingsPanel />);
    const input = await setField('1ファイルの上限', '2000');
    expect(putUploadSettings).not.toHaveBeenCalled();
    expect(input).toHaveValue('50.0');
  });

  it('範囲外（1 MiB 未満）の入力は保存せず元の値へ戻す', async () => {
    render(<UploadSettingsPanel />);
    const input = await setField('ディスクの予備', '0');
    expect(putUploadSettings).not.toHaveBeenCalled();
    expect(input).toHaveValue('1.0');
  });

  it('保存に失敗したら元の値へ戻す（UI を嘘のまま残さない）', async () => {
    vi.mocked(putUploadSettings).mockRejectedValue(new Error('この操作には管理者権限が必要です'));
    render(<UploadSettingsPanel />);
    await setField('1ファイルの上限', '5');
    // 巻き戻しでも settings が変わり行が作り直されるため、要素は取り直す
    await waitFor(async () =>
      expect(await screen.findByRole('textbox', { name: '1ファイルの上限' })).toHaveValue('50.0')
    );
  });

  it('取得に失敗したら失敗を伝える（入力は出さない）', async () => {
    vi.mocked(getUploadSettings).mockRejectedValue(new Error('boom'));
    render(<UploadSettingsPanel />);
    // 上限の節とブラウザ拡張の節の両方で伝える
    expect(await screen.findAllByText('アップロード設定の読み込みに失敗しました')).toHaveLength(2);
    expect(screen.queryByRole('textbox')).toBeNull();
  });
});

describe('UploadSettingsPanel（ブラウザ拡張の作品ファイル）', () => {
  it('小見出しの下に 優先順 → 差分の作品形式 → 全体の上限 の順で並ぶ', async () => {
    render(<UploadSettingsPanel />);
    const heading = await screen.findByRole('heading', { name: 'ブラウザ拡張の作品ファイル' });
    const titles = [
      '本体にする作品ファイルの優先順',
      '差分にするときの作品形式',
      '作品ファイル全体の上限'
    ];
    const nodes = titles.map((t) => screen.getByText(t, { selector: 'p, label, h4' }));
    const follows = (a: Node, b: Node) =>
      Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(follows(heading, nodes[0])).toBe(true);
    expect(follows(nodes[0], nodes[1])).toBe(true);
    expect(follows(nodes[1], nodes[2])).toBe(true);
  });

  it('優先順の並べ替えが、他の項目を保ったまま丸ごと PUT される', async () => {
    render(<UploadSettingsPanel />);
    await userEvent.click((await screen.findAllByRole('button', { name: /上へ/ }))[1]);
    await waitFor(() =>
      expect(putUploadSettings).toHaveBeenCalledWith({
        ...defaults,
        inboxMainKindOrder: ['video', 'images', 'audio', 'text', 'other']
      })
    );
  });

  it('差分の作品形式を変えると丸ごと PUT される', async () => {
    render(<UploadSettingsPanel />);
    await userEvent.click(await screen.findByRole('combobox', { name: '音声' }));
    await userEvent.click(screen.getByRole('option', { name: 'オーディオ' }));
    await waitFor(() =>
      expect(putUploadSettings).toHaveBeenCalledWith({
        ...defaults,
        inboxVariantContentTypes: { images: 'cg', audio: 'audio' }
      })
    );
  });
});
