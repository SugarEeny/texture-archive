import { describe, it, expect, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useSidebarSections } from './useSidebarSections';

describe('useSidebarSections', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  // 初回訪問の見た目。リンク数の多い admin 専用 2 セクションだけ畳んでおく
  it('保存値がなければ admin 専用の 2 セクションだけが閉じている', () => {
    const { result } = renderHook(() => useSidebarSections('/', ''));

    expect(result.current.isOpen('dashboard')).toBe(true);
    expect(result.current.isOpen('contents')).toBe(true);
    expect(result.current.isOpen('lists')).toBe(true);
    expect(result.current.isOpen('playlists')).toBe(true);
    expect(result.current.isOpen('catalog')).toBe(true);
    expect(result.current.isOpen('admin')).toBe(true);
    expect(result.current.isOpen('inbox')).toBe(true);
    expect(result.current.isOpen('add')).toBe(false);
    expect(result.current.isOpen('master')).toBe(false);
  });

  it('toggle で開閉が反転し、別インスタンスでも復元される', () => {
    const { result } = renderHook(() => useSidebarSections('/', ''));

    act(() => result.current.toggle('add'));
    expect(result.current.isOpen('add')).toBe(true);

    act(() => result.current.toggle('catalog'));
    expect(result.current.isOpen('catalog')).toBe(false);

    // リロード相当: 別インスタンスが保存値を読み直す
    const remounted = renderHook(() => useSidebarSections('/', ''));
    expect(remounted.result.current.isOpen('add')).toBe(true);
    expect(remounted.result.current.isOpen('catalog')).toBe(false);
    // 触っていないセクションはデフォルトのまま
    expect(remounted.result.current.isOpen('master')).toBe(false);
    expect(remounted.result.current.isOpen('contents')).toBe(true);
  });

  // 畳んだセクションのページへ直接来ても現在地を見失わないように。
  // ただしこれは初期値の話で、保存値はナビゲーションでは書き換えない
  it('保存値が無いセクションは現在地を含むなら開いた状態から始まる', () => {
    const { result } = renderHook(() => useSidebarSections('/master/tags', ''));
    expect(result.current.isOpen('master')).toBe(true);
    expect(localStorage.getItem('ta.sidebar.openSections')).toBeNull();

    // 離脱すればまた畳まれる
    const away = renderHook(() => useSidebarSections('/contents', ''));
    expect(away.result.current.isOpen('master')).toBe(false);
  });

  // 自動展開はあくまで「まだ意思表示していない」ときの初期値。
  // 現在地にいる間ずっと開きっぱなしを強制されると畳めなくなる
  it('現在地のセクションでも畳める', () => {
    const { result } = renderHook(() => useSidebarSections('/master/tags', ''));
    expect(result.current.isOpen('master')).toBe(true);

    act(() => result.current.toggle('master'));

    expect(result.current.isOpen('master')).toBe(false);
    expect(localStorage.getItem('ta.sidebar.openSections')).toBe('{"master":false}');
  });

  it('明示的に畳んだセクションは現在地になっても開かない', () => {
    localStorage.setItem('ta.sidebar.openSections', JSON.stringify({ catalog: false }));

    const { result } = renderHook(() => useSidebarSections('/creators', ''));

    expect(result.current.isOpen('catalog')).toBe(false);
  });

  // マイリストは `/contents?list=<id>` で、絞り込みドロワーも同じ形の URL を作る。
  // マーカーの有無でどちらの現在地かを決め、コンテンツ / マイリストが二重に光らないようにする
  describe('containsActive', () => {
    it('マイリストの行から開いたときだけマイリストが現在地', () => {
      const fromRow = renderHook(() => useSidebarSections('/contents', '?list=3&from=list'));
      expect(fromRow.result.current.containsActive('lists')).toBe(true);
      expect(fromRow.result.current.containsActive('contents')).toBe(false);
    });

    it('一覧でリスト絞り込みをかけただけならコンテンツが現在地', () => {
      const filtered = renderHook(() => useSidebarSections('/contents', '?list=3'));
      expect(filtered.result.current.containsActive('lists')).toBe(false);
      expect(filtered.result.current.containsActive('contents')).toBe(true);
    });

    it('素の一覧はコンテンツだけが現在地', () => {
      const bare = renderHook(() => useSidebarSections('/contents', ''));
      expect(bare.result.current.containsActive('lists')).toBe(false);
      expect(bare.result.current.containsActive('contents')).toBe(true);
    });

    // 詳細ページもマーカーを引き継ぐので、一覧と同じ規則で持ち主を決める
    it('マイリスト経由で開いた作品詳細はマイリストが現在地', () => {
      const detail = renderHook(() => useSidebarSections('/contents/12', '?list=3&from=list'));
      expect(detail.result.current.containsActive('lists')).toBe(true);
      expect(detail.result.current.containsActive('contents')).toBe(false);
    });

    it('マーカーの無い作品詳細はコンテンツが現在地', () => {
      const detail = renderHook(() => useSidebarSections('/contents/12', ''));
      expect(detail.result.current.containsActive('lists')).toBe(false);
      expect(detail.result.current.containsActive('contents')).toBe(true);
    });

    it('作品追加ページはマーカーの形に関わらず追加セクションのまま', () => {
      const add = renderHook(() => useSidebarSections('/contents/add/purchase', ''));
      expect(add.result.current.containsActive('add')).toBe(true);
      expect(add.result.current.containsActive('contents')).toBe(false);
      expect(add.result.current.containsActive('lists')).toBe(false);
    });

    it('パスで決まるセクションはそのまま判定する', () => {
      const { result } = renderHook(() => useSidebarSections('/master/tags', ''));
      expect(result.current.containsActive('master')).toBe(true);
      expect(result.current.containsActive('catalog')).toBe(false);
    });

    // admin セクションはパスを列挙する作りなので、ページを足したら matches の更新が要る。
    // 忘れると現在地ハイライトと自動展開が効かなくなる
    it.each(['/admin/users', '/admin/backup', '/admin/bulk-tasks', '/settings'])(
      '%s は admin セクションに属する',
      (pathname) => {
        const { result } = renderHook(() => useSidebarSections(pathname, ''));
        expect(result.current.containsActive('admin')).toBe(true);
      }
    );
  });

  it.each([
    ['壊れた JSON', 'not json'],
    ['配列', '["add"]'],
    ['null', 'null']
  ])('保存値が%sならデフォルトへ倒す', (_name, stored) => {
    localStorage.setItem('ta.sidebar.openSections', stored);
    const { result } = renderHook(() => useSidebarSections('/', ''));

    expect(result.current.isOpen('contents')).toBe(true);
    expect(result.current.isOpen('master')).toBe(false);
  });

  it('boolean 以外の値・未知のキーは無視する', () => {
    localStorage.setItem(
      'ta.sidebar.openSections',
      JSON.stringify({ master: 'yes', contents: false, bogus: true })
    );
    const { result } = renderHook(() => useSidebarSections('/', ''));

    // 'yes' は捨てられて defaultOpen(false) が残る
    expect(result.current.isOpen('master')).toBe(false);
    // 正しい boolean は効く
    expect(result.current.isOpen('contents')).toBe(false);
  });

  // 取り込み（ブラウザ拡張の投函）は独立したセクション。matches に載せ忘れると
  // 畳んだ状態でルート行に現在地が出ず、ヘッダー左のページ名も空になる
  it('取り込み /inbox 配下は取り込みセクションの現在地で、追加でも管理でもない', () => {
    const { result } = renderHook(() => useSidebarSections('/inbox/creators', ''));
    expect(result.current.containsActive('inbox')).toBe(true);
    expect(result.current.containsActive('add')).toBe(false);
    expect(result.current.containsActive('admin')).toBe(false);
  });
});
