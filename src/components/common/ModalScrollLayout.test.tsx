import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ModalScrollLayout } from './ModalScrollLayout';

describe('ModalScrollLayout', () => {
  it('中身だけをスクロールする枠に入れ、フッターはその外に置く', () => {
    render(
      <ModalScrollLayout footer={<button>保存する</button>}>
        <p>本文</p>
      </ModalScrollLayout>
    );
    const body = screen.getByTestId('modal-scroll-body');
    expect(body).toHaveClass('min-h-0', 'overflow-y-auto');
    expect(body).toContainElement(screen.getByText('本文'));
    expect(body).not.toContainElement(screen.getByRole('button', { name: '保存する' }));
  });

  it('role などの属性は、中身とフッターの両方を包む要素に付く', () => {
    render(
      <ModalScrollLayout role='alertdialog' aria-modal='true' footer={<button>実行する</button>}>
        <p>本文</p>
      </ModalScrollLayout>
    );
    const dialog = screen.getByRole('alertdialog');
    expect(dialog).toContainElement(screen.getByText('本文'));
    expect(dialog).toContainElement(screen.getByRole('button', { name: '実行する' }));
  });
});
