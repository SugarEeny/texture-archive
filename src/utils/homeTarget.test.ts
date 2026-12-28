import { describe, it, expect } from 'vitest';
import { resolveHomePath } from './homeTarget';
import { createMockDashboardSummary } from '../test-utils/mockDashboard';

const own = (id: string, sortOrder = 0) => createMockDashboardSummary({ id, sortOrder });
const others = (id: string) =>
  createMockDashboardSummary({ id, isOwner: false, ownerName: 'someone', isPublic: true });

describe('resolveHomePath', () => {
  it('作品一覧を選んでいれば /contents', () => {
    expect(resolveHomePath({ kind: 'contents' }, [own('a')])).toBe('/contents');
  });

  it('作品一覧はダッシュボードが0件でも /contents（ダッシュボードに依存しない）', () => {
    expect(resolveHomePath({ kind: 'contents' }, [])).toBe('/contents');
  });

  it('指定したダッシュボードがあればそこへ', () => {
    expect(resolveHomePath({ kind: 'dashboard', dashboardId: 'b' }, [own('a'), own('b')])).toBe(
      '/dashboard/b'
    );
  });

  // 消された盤を指したまま行き止まりにしない（サーバーは存在チェックをしない）
  it('指定したダッシュボードが消えていたら自分の先頭へ', () => {
    expect(resolveHomePath({ kind: 'dashboard', dashboardId: 'gone' }, [own('a'), own('b')])).toBe(
      '/dashboard/a'
    );
  });

  it('指定したダッシュボードが消えていて、自分の盤も無ければ空状態へ', () => {
    expect(resolveHomePath({ kind: 'dashboard', dashboardId: 'gone' }, [])).toBe('/dashboard');
  });

  // 他人の公開ダッシュボードは選択肢に出さない。非公開に戻されると行き止まりになるため、
  // 直接 API を叩いて保存された値でも自分の盤へ倒す
  it('他人の公開ダッシュボードを指していても自分の先頭へ倒す', () => {
    expect(
      resolveHomePath({ kind: 'dashboard', dashboardId: 'theirs' }, [others('theirs'), own('a')])
    ).toBe('/dashboard/a');
  });

  it('first-dashboard は自分の先頭ダッシュボードへ', () => {
    expect(resolveHomePath({ kind: 'first-dashboard' }, [own('a'), own('b')])).toBe('/dashboard/a');
  });

  it('先頭の判定は配列の並び順（サーバーの sortOrder 順）に従う', () => {
    const list = [others('x'), own('b', 1), own('a', 2)];
    expect(resolveHomePath({ kind: 'first-dashboard' }, list)).toBe('/dashboard/b');
  });

  it('自分のダッシュボードが1件も無ければ空状態（/dashboard）へ', () => {
    expect(resolveHomePath({ kind: 'first-dashboard' }, [])).toBe('/dashboard');
    // 他人の公開分しか無い場合も同じ（他人の盤をホームにはしない）
    expect(resolveHomePath({ kind: 'first-dashboard' }, [others('x')])).toBe('/dashboard');
  });
});
