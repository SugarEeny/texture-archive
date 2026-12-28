import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HashSettingsSection } from './HashSettingsSection';

vi.mock('../../services/duplicateSettingsApi', () => ({
  getDuplicateSettings: vi.fn(),
  putDuplicateSettings: vi.fn()
}));

import { getDuplicateSettings, putDuplicateSettings } from '../../services/duplicateSettingsApi';

const allOn = { fingerprintOnUpload: { image: true, video: true, audio: true } };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getDuplicateSettings).mockResolvedValue(structuredClone(allOn));
  vi.mocked(putDuplicateSettings).mockImplementation(async (s) => structuredClone(s));
});

describe('HashSettingsSection', () => {
  it('3種別のトグルを表示し、既定は全て ON', async () => {
    render(<HashSettingsSection />);
    const image = await screen.findByRole('switch', { name: '画像・漫画・CG集・PDF' });
    expect(image).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('switch', { name: '動画（16フレーム抽出）' })).toHaveAttribute(
      'aria-checked',
      'true'
    );
    expect(screen.getByRole('switch', { name: '音声' })).toHaveAttribute('aria-checked', 'true');
  });

  // fpcalc が無い環境では ON でも計算されない。設定画面で先に知らせる
  it('音声のトグルには fpcalc が必要である注記を出す', async () => {
    render(<HashSettingsSection />);
    await screen.findByRole('switch', { name: '音声' });
    expect(
      screen.getByText(/fpcalc（chromaprint）が必要です。無い環境では自動的に無効になります/)
    ).toBeInTheDocument();
  });

  it('サーバーが OFF を返していればトグルも OFF', async () => {
    vi.mocked(getDuplicateSettings).mockResolvedValue({
      fingerprintOnUpload: { image: true, video: false, audio: false }
    });
    render(<HashSettingsSection />);
    expect(await screen.findByRole('switch', { name: '動画（16フレーム抽出）' })).toHaveAttribute(
      'aria-checked',
      'false'
    );
    expect(screen.getByRole('switch', { name: '音声' })).toHaveAttribute('aria-checked', 'false');
  });

  // PUT は丸ごと差し替えなので、切り替えなかった種別も一緒に送る必要がある
  it('トグルを切ると他の種別を保ったまま丸ごと PUT する', async () => {
    render(<HashSettingsSection />);
    const video = await screen.findByRole('switch', { name: '動画（16フレーム抽出）' });
    await userEvent.click(video);
    await waitFor(() =>
      expect(putDuplicateSettings).toHaveBeenCalledWith({
        fingerprintOnUpload: { image: true, video: false, audio: true }
      })
    );
    expect(video).toHaveAttribute('aria-checked', 'false');
  });

  it('保存に失敗したらトグルを元の状態へ戻す（UI を嘘のまま残さない）', async () => {
    vi.mocked(putDuplicateSettings).mockRejectedValue(
      new Error('この操作には管理者権限が必要です')
    );
    render(<HashSettingsSection />);
    const audio = await screen.findByRole('switch', { name: '音声' });
    await userEvent.click(audio);
    await waitFor(() => expect(audio).toHaveAttribute('aria-checked', 'true'));
  });

  it('取得に失敗したら失敗を伝える（トグルは出さない）', async () => {
    vi.mocked(getDuplicateSettings).mockRejectedValue(new Error('boom'));
    render(<HashSettingsSection />);
    expect(await screen.findByText('重複検出設定の読み込みに失敗しました')).toBeInTheDocument();
    expect(screen.queryByRole('switch')).toBeNull();
  });
});
