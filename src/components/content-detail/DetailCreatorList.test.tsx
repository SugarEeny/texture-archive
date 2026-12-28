import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DetailCreatorList } from './DetailCreatorList';
import { Creator } from '../../types/ui';

const mockNavigate = vi.fn();
vi.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate
}));

describe('DetailCreatorList', () => {
  it('クリエイター名が表示される', () => {
    const creators: Creator[] = [
      { id: 1, name: '山田太郎', roleId: 'illust', roleName: 'イラスト' }
    ];
    render(<DetailCreatorList creators={creators} />);
    expect(screen.getByText('山田太郎')).toBeInTheDocument();
  });

  it('ロール名が表示される', () => {
    const creators: Creator[] = [
      { id: 1, name: '山田太郎', roleId: 'illust', roleName: 'イラスト' }
    ];
    render(<DetailCreatorList creators={creators} />);
    expect(screen.getByText('イラスト')).toBeInTheDocument();
  });

  it('クリエイターが空の場合にセクションが非表示', () => {
    const { container } = render(<DetailCreatorList creators={[]} />);
    expect(container.innerHTML).toBe('');
  });

  it('複数クリエイターが全て表示される', () => {
    const creators: Creator[] = [
      { id: 1, name: '佐藤健一', roleId: 'director', roleName: '監督' },
      { id: 2, name: '鈴木美咲', roleId: 'script', roleName: '脚本' }
    ];
    render(<DetailCreatorList creators={creators} />);
    expect(screen.getByText('佐藤健一')).toBeInTheDocument();
    expect(screen.getByText('鈴木美咲')).toBeInTheDocument();
  });

  it('クリエイターをクリックすると /creators/:id へ遷移する', async () => {
    const creators: Creator[] = [
      { id: 1, name: '山田太郎', roleId: 'illust', roleName: 'イラスト' }
    ];
    render(<DetailCreatorList creators={creators} />);
    await userEvent.click(screen.getByRole('button', { name: /山田太郎/ }));
    expect(mockNavigate).toHaveBeenCalledWith('/creators/1');
  });

  // 3列固定だと「作者」1人の作品でも3列ぶんの幅を使い、10人いると縦に4段伸びていた。
  // 名前の長さがまちまちなので、中身の幅で並べたほうが密度が上がる
  it('列を決めず幅なりに折り返す', () => {
    const creators: Creator[] = [
      { id: 1, name: '山田太郎', roleId: 'illust', roleName: 'イラスト' }
    ];
    const { container } = render(<DetailCreatorList creators={creators} />);
    const row = container.querySelector('.flex-wrap');
    expect(row).not.toBeNull();
    expect(row?.className).not.toContain('grid-cols');
  });

  // 全幅レイアウトでは1行に入る人数がそのまま増える
  it('狭い箱では一回り小さくする（判断はビューポートでなく箱の幅）', () => {
    const creators: Creator[] = [
      { id: 1, name: '山田太郎', roleId: 'illust', roleName: 'イラスト' }
    ];
    const { container } = render(<DetailCreatorList creators={creators} />);
    expect(container.querySelector('.\\@container')).not.toBeNull();
    const avatar = screen.getByText('山');
    // 既定 32px、箱が広がったら 40px
    expect(avatar.className).toContain('size-8');
    expect(avatar.className).toContain('@md:size-10');
  });

  // 名前が長い人がいても行が崩れない
  it('役割と名前は truncate する', () => {
    const creators: Creator[] = [
      { id: 1, name: 'とても長い名前のクリエイター', roleId: 'illust', roleName: 'イラスト' }
    ];
    render(<DetailCreatorList creators={creators} />);
    expect(screen.getByText('とても長い名前のクリエイター').className).toContain('truncate');
    expect(screen.getByText('イラスト').className).toContain('truncate');
  });
});
