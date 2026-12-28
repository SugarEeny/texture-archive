import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { DEFAULT_BOX_STYLE } from '../../../types/dashboard';
import type { TextWidget as TextWidgetConfig } from '../../../types/dashboard';
import { TextWidget } from './TextWidget';

function makeWidget(overrides: Partial<TextWidgetConfig> = {}): TextWidgetConfig {
  return {
    id: 'w1',
    type: 'text',
    layout: { x: 0, y: 0, w: 6, h: 2 },
    style: DEFAULT_BOX_STYLE,
    text: 'ようこそ',
    size: 'md',
    align: 'left',
    weight: 'normal',
    ...overrides
  };
}

function renderWidget(overrides: Partial<TextWidgetConfig> = {}, isEditing = false) {
  return render(<TextWidget widget={makeWidget(overrides)} isEditing={isEditing} />);
}

describe('TextWidget: 本文', () => {
  it('本文をそのまま出す', () => {
    renderWidget({ text: '今月の新刊' });

    expect(screen.getByText('今月の新刊')).toBeInTheDocument();
  });

  it('改行を保ったまま描く（メモとして使うため潰さない）', () => {
    renderWidget({ text: '1行目\n2行目' });

    const body = screen.getByTestId('text-widget-body');
    // textContent は改行をそのまま持つ。見た目を潰さないのは whitespace-pre-wrap の役目
    expect(body).toHaveTextContent('1行目');
    expect(body.textContent).toBe('1行目\n2行目');
    expect(body).toHaveClass('whitespace-pre-wrap');
  });
});

describe('TextWidget: 見た目の指定', () => {
  it('size を文字サイズへ写す', () => {
    renderWidget({ size: 'xl' });

    const body = screen.getByTestId('text-widget-body');
    expect(body).toHaveAttribute('data-size', 'xl');
    expect(body).toHaveClass('text-3xl');
  });

  it('size=sm は最小段階になる', () => {
    renderWidget({ size: 'sm' });

    expect(screen.getByTestId('text-widget-body')).toHaveClass('text-sm');
  });

  it('align を揃えへ写す', () => {
    renderWidget({ align: 'center' });

    const body = screen.getByTestId('text-widget-body');
    expect(body).toHaveAttribute('data-align', 'center');
    expect(body).toHaveClass('text-center');
  });

  it('weight を太さへ写す', () => {
    renderWidget({ weight: 'bold' });

    const body = screen.getByTestId('text-widget-body');
    expect(body).toHaveAttribute('data-weight', 'bold');
    expect(body).toHaveClass('font-bold');
  });

  it('文字色はトークン（text-foreground）で、箱の背景には触れない', () => {
    renderWidget();

    expect(screen.getByTestId('text-widget-body')).toHaveClass('text-foreground');
  });
});

describe('TextWidget: 空のとき', () => {
  it('編集中は入力を促す案内を出す', () => {
    renderWidget({ text: '' }, true);

    expect(screen.getByText('テキストを入力してください')).toBeInTheDocument();
  });

  it('閲覧中は何も出さない（空の箱を飾りとして置けるようにするため）', () => {
    const { container } = renderWidget({ text: '' }, false);

    expect(screen.queryByText('テキストを入力してください')).not.toBeInTheDocument();
    expect(container).toBeEmptyDOMElement();
  });

  it('空白だけの本文も「空」として扱う', () => {
    renderWidget({ text: '   \n ' }, true);

    expect(screen.getByText('テキストを入力してください')).toBeInTheDocument();
  });

  it('編集中でも本文があれば案内は出さない', () => {
    renderWidget({ text: 'あり' }, true);

    expect(screen.queryByText('テキストを入力してください')).not.toBeInTheDocument();
  });
});
