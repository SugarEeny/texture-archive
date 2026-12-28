import { createRef } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FileListFooter } from './FileListFooter';

function setup(over: Partial<React.ComponentProps<typeof FileListFooter>> = {}) {
  const onPick = vi.fn();
  const videoRef = createRef<HTMLVideoElement>();
  const utils = render(
    <FileListFooter
      name='a.jpg'
      size={2048}
      isVideo={false}
      videoRef={videoRef}
      subjectKey='k'
      pickability={{ ok: true }}
      isCurrentSelected={false}
      onPick={onPick}
      {...over}
    />
  );
  return { onPick, videoRef, ...utils };
}

describe('FileListFooter', () => {
  it('名前とサイズ・主ボタン「サムネイルに設定して閉じる」', async () => {
    const { onPick } = setup();
    expect(screen.getByText('a.jpg')).toBeInTheDocument();
    expect(screen.getByText('2.0 KB')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'サムネイルに設定して閉じる' }));
    expect(onPick).toHaveBeenCalled();
  });

  it('現在のサムネイルなら「再設定して閉じる」', () => {
    setup({ isCurrentSelected: true });
    expect(screen.getByRole('button', { name: '再設定して閉じる' })).toBeInTheDocument();
  });

  it('押せない時は disabled で理由を出す', () => {
    const reason = '大きすぎるためサムネイルにできません（50MB まで）';
    setup({ pickability: { ok: false, reason } });
    expect(screen.getByRole('button')).toBeDisabled();
    expect(screen.getByText(reason)).toBeInTheDocument();
  });

  it('何も選んでいない時も disabled', () => {
    setup({ name: null, size: null, pickability: null });
    expect(screen.getByRole('button')).toBeDisabled();
  });

  it('動画: 「サイズ · 12:34.56 のフレームを設定します」が再生位置に追従する', () => {
    const video = document.createElement('video');
    let t = 0;
    Object.defineProperty(video, 'currentTime', { get: () => t });
    const ref = { current: video };
    render(
      <FileListFooter
        name='v.mp4'
        size={2048}
        isVideo
        videoRef={ref}
        subjectKey='k'
        pickability={{ ok: true }}
        isCurrentSelected={false}
        onPick={vi.fn()}
      />
    );
    expect(screen.getByText('2.0 KB · 0:00.00 のフレームを設定します')).toBeInTheDocument();
    t = 754.56;
    act(() => void video.dispatchEvent(new Event('timeupdate')));
    expect(screen.getByText('2.0 KB · 12:34.56 のフレームを設定します')).toBeInTheDocument();
  });
});
