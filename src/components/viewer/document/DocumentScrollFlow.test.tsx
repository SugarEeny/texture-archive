import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DocumentScrollFlow } from './DocumentScrollFlow';

const viewport = { width: 400, height: 600 };

function renderFlow(writingMode: 'horizontal' | 'vertical', pageMargin = 24) {
  render(
    <DocumentScrollFlow writingMode={writingMode} viewport={viewport} pageMargin={pageMargin}>
      <p>本文</p>
    </DocumentScrollFlow>
  );
  return screen.getByTestId('document-scroll');
}

describe('DocumentScrollFlow', () => {
  it('横書きは縦スクロール', () => {
    const el = renderFlow('horizontal');
    expect(el.style.overflowY).toBe('auto');
    expect(el.style.overflowX).toBe('hidden');
    expect(el.style.writingMode).toBe('');
  });

  it('縦書きは横スクロール（writing-mode はスクロールコンテナ自身に置く）', () => {
    const el = renderFlow('vertical');
    expect(el.style.overflowX).toBe('auto');
    expect(el.style.overflowY).toBe('hidden');
    // スクロール原点を右端に固定するため、コンテナ自身が vertical-rl でなければならない
    expect(el.style.writingMode).toBe('vertical-rl');
  });

  it.each(['horizontal', 'vertical'] as const)(
    'スクロールアンカリングを切る（チャンク継ぎ足しの位置補正と二重にならないよう） / %s',
    mode => {
      expect(renderFlow(mode).style.overflowAnchor).toBe('none');
    }
  );

  // 横書き（縦スクロール）は高さを全高にして上下の境界線 border まで本文を描く。幅は枠を維持
  it('横書きは幅が本文領域・高さが全高(100%)', () => {
    const el = renderFlow('horizontal');
    expect(el.style.width).toBe('400px');
    expect(el.style.height).toBe('100%');
  });

  // 縦書き（横スクロール）は幅を全幅にして画面左右端まで本文を描く（見切れ防止）。高さは枠を維持
  it('縦書きは幅が全幅(100%)・高さは本文領域', () => {
    const el = renderFlow('vertical');
    expect(el.style.width).toBe('100%');
    expect(el.style.height).toBe('600px');
  });

  // 文書の先頭/末尾だけの余白（スクロール軸方向）。中間スクロールでは流れて消える
  it.each(['horizontal', 'vertical'] as const)(
    'paddingBlock に pageMargin を入れて先頭/末尾の余白にする / %s',
    mode => {
      const el = renderFlow(mode, 32);
      expect(el.style.paddingBlock).toBe('32px');
    }
  );

  it('子（本文）を描画する', () => {
    renderFlow('horizontal');
    expect(screen.getByText('本文')).toBeInTheDocument();
  });
});
