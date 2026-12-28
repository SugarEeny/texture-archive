import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { DetailUploadBlockedNotice } from './DetailUploadBlockedNotice';

describe('DetailUploadBlockedNotice', () => {
  // ほかの端末の画面は完了しても切り替わらないので、次の一手（再読み込み）まで書く
  it('表示できない理由と、開けるようになる条件を出す', () => {
    render(<DetailUploadBlockedNotice />);
    expect(screen.getByText('アップロード中のため表示できません')).toBeInTheDocument();
    expect(
      screen.getByText(/ほかの端末で開いている場合は、再読み込みが要ります/)
    ).toBeInTheDocument();
  });
});
