import { describe, it, expect } from 'vitest';
import { cn } from './utils';

/**
 * cn() は clsx + tailwind-merge。
 *
 * src/index.css の `[data-slot][class~='rounded-md']` 上書きルール（shadcn のコントロール類の
 * 角丸を texture-archive の基準値 10px へ引き上げる）は、「呼び出し側が角丸を上書きしたら基底の rounded-md が
 * クラス列から消える」という tailwind-merge の挙動を前提にしている。
 * ここが壊れると rounded-full なボタンが静かに 10px の角丸に化けるため、前提を固定しておく。
 */
describe('cn', () => {
  it('呼び出し側の角丸指定は基底の rounded-md を打ち消す', () => {
    expect(cn('rounded-md', 'rounded-full')).not.toContain('rounded-md');
    expect(cn('rounded-md', 'rounded-none')).not.toContain('rounded-md');
    expect(cn('rounded-md', 'rounded-xl')).not.toContain('rounded-md');
  });

  it('打ち消した側のクラスは残る', () => {
    expect(cn('rounded-md', 'rounded-full')).toContain('rounded-full');
  });

  it('上書きが無ければ rounded-md はそのまま残る', () => {
    expect(cn('rounded-md', 'border', 'px-3')).toContain('rounded-md');
  });

  it('角丸以外のクラスは巻き添えで消えない', () => {
    const result = cn('rounded-md border px-3', 'rounded-full');
    expect(result).toContain('border');
    expect(result).toContain('px-3');
  });
});
