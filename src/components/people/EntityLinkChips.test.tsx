import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { EntityLinkChips } from './EntityLinkChips';
import type { EntityLink } from '../../services/api';

function createLink(overrides: Partial<EntityLink> = {}): EntityLink {
  return {
    id: 1,
    url: 'https://example.com/creators/1',
    label: null,
    sortOrder: 0,
    platform: null,
    resolvedBy: null,
    ...overrides
  };
}

describe('EntityLinkChips', () => {
  it('リンクが0件なら何も描画しない', () => {
    const { container } = render(<EntityLinkChips links={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('label があれば label を表示名にする', () => {
    render(<EntityLinkChips links={[createLink({ label: '公式サイト' })]} />);
    expect(screen.getByRole('link', { name: '公式サイト' })).toBeInTheDocument();
  });

  it('label が無ければ platform.name を表示名にする', () => {
    render(
      <EntityLinkChips
        links={[
          createLink({
            label: null,
            platform: { id: 3, name: 'サンプルストアA', iconPath: null }
          })
        ]}
      />
    );
    expect(screen.getByRole('link', { name: 'サンプルストアA' })).toBeInTheDocument();
  });

  it('label も platform も無ければ URL のホスト名を表示名にする', () => {
    render(
      <EntityLinkChips
        links={[createLink({ url: 'https://shop.example.net/users/7?tab=works' })]}
      />
    );
    expect(screen.getByRole('link', { name: 'shop.example.net' })).toBeInTheDocument();
  });

  // ホスト名の抽出に失敗しても「表示名が空のチップ」にはしない
  it('URL としてパースできなければ文字列をそのまま表示名にする', () => {
    render(<EntityLinkChips links={[createLink({ url: 'これはURLではない' })]} />);
    expect(screen.getByText('これはURLではない')).toBeInTheDocument();
  });

  it('別タブで開き参照元とウィンドウ参照を渡さない', () => {
    render(<EntityLinkChips links={[createLink({ label: '公式サイト' })]} />);
    const anchor = screen.getByRole('link', { name: '公式サイト' });
    expect(anchor).toHaveAttribute('target', '_blank');
    expect(anchor).toHaveAttribute('rel', 'noopener noreferrer');
  });

  // サーバー側でも弾いているが、表示側でも多層で守る（javascript: 等の実行を防ぐ）
  it.each(['javascript:alert(1)', 'data:text/html,x', 'ftp://example.com/pub', '/creators/1'])(
    'http(s) 以外の URL（%s）はリンクにせずテキストで出す',
    (url) => {
      render(<EntityLinkChips links={[createLink({ url, label: '危険なリンク' })]} />);
      expect(screen.queryByRole('link')).not.toBeInTheDocument();
      expect(screen.getByText('危険なリンク')).toBeInTheDocument();
    }
  );

  describe('アイコン', () => {
    it('platform.iconPath があればプラットフォームのアイコン画像を出す', () => {
      const { container } = render(
        <EntityLinkChips
          links={[
            createLink({
              platform: { id: 42, name: 'サンプルストアA', iconPath: 'platforms/42.png' }
            })
          ]}
        />
      );
      expect(container.querySelector('img')).toHaveAttribute(
        'src',
        '/api/media/platforms/42/icon?v=42.png'
      );
    });

    it('platform が無ければ画像を出さず汎用アイコンにフォールバックする', () => {
      const { container } = render(<EntityLinkChips links={[createLink()]} />);
      expect(container.querySelector('img')).toBeNull();
      expect(container.querySelector('svg')).toBeInTheDocument();
    });

    it('iconPath が null なら画像を出さず汎用アイコンにフォールバックする', () => {
      const { container } = render(
        <EntityLinkChips
          links={[createLink({ platform: { id: 42, name: 'サンプルストアA', iconPath: null } })]}
        />
      );
      expect(container.querySelector('img')).toBeNull();
      expect(container.querySelector('svg')).toBeInTheDocument();
    });

    // 画像だけ消えると幅が詰まってチップの並びがずれるため、同じ枠の汎用アイコンへ差し替える
    it('画像の読み込みに失敗したら汎用アイコンへ差し替える', () => {
      const { container } = render(
        <EntityLinkChips
          links={[
            createLink({
              platform: { id: 42, name: 'サンプルストアA', iconPath: 'platforms/42.png' }
            })
          ]}
        />
      );
      const img = container.querySelector('img');
      expect(img).not.toBeNull();

      fireEvent.error(img as HTMLImageElement);

      expect(container.querySelector('img')).toBeNull();
      expect(container.querySelector('svg')).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'サンプルストアA' })).toBeInTheDocument();
    });
  });

  // 並び順の責務はサーバー（sortOrder 順で返す）。表示側は配列順をそのまま守る
  it('配列の順序どおりに並べる', () => {
    render(
      <EntityLinkChips
        links={[
          createLink({ id: 3, label: '3番目', sortOrder: 2 }),
          createLink({ id: 1, label: '1番目', sortOrder: 0 }),
          createLink({ id: 2, label: '2番目', sortOrder: 1 })
        ]}
      />
    );
    const labels = screen.getAllByRole('link').map((a) => a.textContent);
    expect(labels).toEqual(['3番目', '1番目', '2番目']);
  });

  it('http と https は従来どおりリンクにする', () => {
    render(
      <EntityLinkChips
        links={[
          createLink({ id: 1, url: 'http://example.com/a', label: '平文' }),
          createLink({ id: 2, url: 'https://example.com/b', label: '暗号化' })
        ]}
      />
    );
    expect(screen.getByRole('link', { name: '平文' })).toHaveAttribute(
      'href',
      'http://example.com/a'
    );
    expect(screen.getByRole('link', { name: '暗号化' })).toHaveAttribute(
      'href',
      'https://example.com/b'
    );
  });

  describe('外部リンクの印と tone', () => {
    it('リンク化されるチップの末尾に外部リンクのアイコンが付く（装飾なので aria-hidden）', () => {
      render(<EntityLinkChips links={[createLink({ label: '公式サイト' })]} />);
      const icons = screen.getByRole('link', { name: '公式サイト' }).querySelectorAll('svg');
      const last = icons[icons.length - 1];
      expect(last).toHaveAttribute('aria-hidden', 'true');
      expect(last.getAttribute('class')).toContain('size-3');
    });

    it('リンク化しない（http(s) 以外の）チップには外部リンクのアイコンを付けない', () => {
      render(
        <EntityLinkChips links={[createLink({ url: 'javascript:alert(1)', label: '危険' })]} />
      );
      const chip = screen.getByText('危険').parentElement!;
      expect(chip.querySelectorAll('svg')).toHaveLength(1);
    });

    it('既定は通常の面（bg-muted）', () => {
      render(<EntityLinkChips links={[createLink({ label: '公式サイト' })]} />);
      const cls = screen.getByRole('link').className;
      expect(cls).toContain('bg-muted');
      expect(cls).not.toContain('bg-on-art-track');
    });

    it('tone=onArt は帯の上用の固定色で、ホバーも不透明側のトークン', () => {
      render(<EntityLinkChips tone='onArt' links={[createLink({ label: '公式サイト' })]} />);
      const cls = screen.getByRole('link').className;
      expect(cls).toContain('bg-on-art-track');
      expect(cls).toContain('text-on-art-fg');
      expect(cls).toContain('hover:bg-on-art-scrim');
      expect(cls).not.toContain('bg-muted');
    });

    it('tone=auto は通常の面で、@2xl 以上だけ onArt になる', () => {
      render(<EntityLinkChips tone='auto' links={[createLink({ label: '公式サイト' })]} />);
      const cls = screen.getByRole('link').className;
      expect(cls).toContain('bg-muted');
      expect(cls).toContain('@2xl:bg-on-art-track');
      expect(cls).toContain('@2xl:text-on-art-fg');
    });
  });
});
