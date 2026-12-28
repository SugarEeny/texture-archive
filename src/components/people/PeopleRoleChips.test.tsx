import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PeopleRoleChips } from './PeopleRoleChips';

const roleCounts = [
  { roleId: 'author', roleName: '作者', count: 20 },
  { roleId: 'illust', roleName: 'イラスト', count: 12 }
];

describe('PeopleRoleChips', () => {
  it('「すべて」と各ロールのチップを件数付きで表示する', () => {
    render(
      <PeopleRoleChips
        roleCounts={roleCounts}
        totalCount={32}
        activeRole={null}
        onRoleChange={vi.fn()}
      />
    );
    expect(screen.getByRole('button', { name: /すべて.*32/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /作者.*20/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /イラスト.*12/ })).toBeInTheDocument();
  });

  it('roleCounts が空なら何も描かない', () => {
    const { container } = render(
      <PeopleRoleChips roleCounts={[]} totalCount={5} activeRole={null} onRoleChange={vi.fn()} />
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('activeRole に一致するチップだけが選択色になる', () => {
    render(
      <PeopleRoleChips
        roleCounts={roleCounts}
        totalCount={32}
        activeRole='illust'
        onRoleChange={vi.fn()}
      />
    );
    expect(screen.getByRole('button', { name: /イラスト/ }).className).toContain('bg-primary-soft');
    expect(screen.getByRole('button', { name: /作者/ }).className).not.toContain('bg-primary');
    expect(screen.getByRole('button', { name: /すべて/ }).className).not.toContain('bg-primary');
  });

  it('ロールチップをクリックすると onRoleChange がそのロールIDで呼ばれる', async () => {
    const onRoleChange = vi.fn();
    render(
      <PeopleRoleChips
        roleCounts={roleCounts}
        totalCount={32}
        activeRole={null}
        onRoleChange={onRoleChange}
      />
    );
    await userEvent.click(screen.getByRole('button', { name: /イラスト/ }));
    expect(onRoleChange).toHaveBeenCalledWith('illust');
  });

  it('「すべて」をクリックすると onRoleChange が null で呼ばれる', async () => {
    const onRoleChange = vi.fn();
    render(
      <PeopleRoleChips
        roleCounts={roleCounts}
        totalCount={32}
        activeRole='illust'
        onRoleChange={onRoleChange}
      />
    );
    await userEvent.click(screen.getByRole('button', { name: /すべて/ }));
    expect(onRoleChange).toHaveBeenCalledWith(null);
  });

  it('className を外側の div に足せる', () => {
    const { container } = render(
      <PeopleRoleChips
        roleCounts={roleCounts}
        totalCount={32}
        activeRole={null}
        onRoleChange={vi.fn()}
        className='justify-end'
      />
    );
    expect((container.firstChild as HTMLElement).className).toContain('justify-end');
  });
});
