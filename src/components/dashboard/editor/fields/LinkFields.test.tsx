import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { DEFAULT_BOX_STYLE } from '../../../../types/dashboard';
import type { LinkWidget, LinkWidgetItem } from '../../../../types/dashboard';
import { LinkFields } from './LinkFields';

const INVALID_HREF_MESSAGE = 'リンク先はアプリ内のパス（/ で始まる）を指定してください';

function item(overrides: Partial<LinkWidgetItem> = {}): LinkWidgetItem {
  return { id: 'i1', icon: 'star', label: 'お気に入り', href: '/contents?fav=1', ...overrides };
}

function makeWidget(items: LinkWidgetItem[] = []): LinkWidget {
  return {
    id: 'w1',
    type: 'link',
    layout: { x: 0, y: 0, w: 6, h: 3 },
    style: DEFAULT_BOX_STYLE,
    items
  };
}

function setup(items: LinkWidgetItem[] = []) {
  const onPatch = vi.fn();
  const user = userEvent.setup();
  render(<LinkFields widget={makeWidget(items)} onPatch={onPatch} />);
  return { onPatch, user };
}

/** onPatch は差分だけを返す。最後の呼び出しの items を見る */
function lastItems(onPatch: ReturnType<typeof vi.fn>): LinkWidgetItem[] {
  return onPatch.mock.calls.at(-1)?.[0].items as LinkWidgetItem[];
}

describe('LinkFields: 項目の増減', () => {
  it('0件なら追加を促す', () => {
    setup([]);

    expect(screen.getByText('リンクがまだありません')).toBeInTheDocument();
  });

  it('追加すると既定値の項目が1件増える', async () => {
    const { onPatch, user } = setup([]);

    await user.click(screen.getByRole('button', { name: 'リンクを追加' }));

    const items = lastItems(onPatch);
    expect(items).toHaveLength(1);
    // 追加直後にそのまま保存できる値であること（zod は空ラベル・非パスを弾く）
    expect(items[0].label.length).toBeGreaterThan(0);
    expect(items[0].href.startsWith('/')).toBe(true);
    expect(items[0].id).toBeTruthy();
  });

  // LAN の HTTP では crypto.randomUUID が無く、追加ボタンで TypeError になっていた
  describe('crypto.randomUUID が無い環境', () => {
    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it('追加できて id が付く', async () => {
      vi.stubGlobal('crypto', { getRandomValues: crypto.getRandomValues.bind(crypto) });
      const { onPatch, user } = setup([]);

      await user.click(screen.getByRole('button', { name: 'リンクを追加' }));

      expect(lastItems(onPatch)[0].id).toMatch(/^[0-9a-f-]{36}$/);
    });
  });

  it('20件に達したら追加できない（zod の上限と揃える）', () => {
    const items = Array.from({ length: 20 }, (_, i) =>
      item({ id: `i${i}`, label: `リンク${i}`, href: `/contents?p=${i}` })
    );
    setup(items);

    expect(screen.getByRole('button', { name: 'リンクを追加' })).toBeDisabled();
  });

  it('削除するとその項目だけ消える', async () => {
    const { onPatch, user } = setup([item(), item({ id: 'i2', label: '積読' })]);

    await user.click(screen.getAllByRole('button', { name: '削除' })[0]);

    expect(lastItems(onPatch)).toHaveLength(1);
    expect(lastItems(onPatch)[0].id).toBe('i2');
  });
});

describe('LinkFields: 並べ替え', () => {
  it('下へで次の項目と入れ替わる', async () => {
    const { onPatch, user } = setup([item(), item({ id: 'i2', label: '積読' })]);

    await user.click(screen.getAllByRole('button', { name: '下へ' })[0]);

    expect(lastItems(onPatch).map((i) => i.id)).toEqual(['i2', 'i1']);
  });

  it('上へで前の項目と入れ替わる', async () => {
    const { onPatch, user } = setup([item(), item({ id: 'i2', label: '積読' })]);

    await user.click(screen.getAllByRole('button', { name: '上へ' })[1]);

    expect(lastItems(onPatch).map((i) => i.id)).toEqual(['i2', 'i1']);
  });

  it('両端では動かせない', () => {
    setup([item(), item({ id: 'i2', label: '積読' })]);

    expect(screen.getAllByRole('button', { name: '上へ' })[0]).toBeDisabled();
    expect(screen.getAllByRole('button', { name: '下へ' })[1]).toBeDisabled();
  });
});

describe('LinkFields: ラベル', () => {
  it('入力すると onPatch へ返す', async () => {
    const { onPatch, user } = setup([item({ label: '' })]);

    await user.type(screen.getByLabelText('ラベル'), '新着');

    expect(lastItems(onPatch)[0].label).toBe('新着');
  });

  it('空のラベルは保存せず理由を出す（zod が min(1) で弾くため）', async () => {
    const { onPatch, user } = setup([item()]);

    await user.clear(screen.getByLabelText('ラベル'));

    expect(onPatch).not.toHaveBeenCalled();
    expect(screen.getByText('ラベルを入力してください')).toBeInTheDocument();
  });
});

describe('LinkFields: リンク先', () => {
  it('アプリ内のパスなら onPatch へ返す', async () => {
    const { onPatch, user } = setup([item()]);
    const href = screen.getByLabelText('リンク先');

    await user.clear(href);
    await user.type(href, '/contents?list=3');

    expect(lastItems(onPatch)[0].href).toBe('/contents?list=3');
  });

  it('/ で始まらない入力はその場で弾き、保存しない', async () => {
    const { onPatch, user } = setup([item()]);
    const href = screen.getByLabelText('リンク先');

    await user.clear(href);
    await user.type(href, 'https://example.com');

    expect(onPatch).not.toHaveBeenCalled();
    expect(screen.getByText(INVALID_HREF_MESSAGE)).toBeInTheDocument();
    // 入力した文字は消さない（消すと何を打ったか分からなくなる）
    expect(href).toHaveValue('https://example.com');
    expect(href).toHaveAttribute('aria-invalid', 'true');
  });

  it('// で始まる入力（プロトコル相対 URL）も弾く', async () => {
    const { onPatch, user } = setup([item()]);
    const href = screen.getByLabelText('リンク先');

    await user.clear(href);
    await user.type(href, '//example.com');

    // 1文字目の '/' だけは正しいパスなので通る。`//` になった時点から先は一切渡らない
    const saved = onPatch.mock.calls.map((c) => (c[0].items as LinkWidgetItem[])[0].href);
    expect(saved.some((h) => h.startsWith('//'))).toBe(false);
    expect(screen.getByText(INVALID_HREF_MESSAGE)).toBeInTheDocument();
    expect(href).toHaveValue('//example.com');
  });

  it('弾いたあとに直せば保存される', async () => {
    const { onPatch, user } = setup([item()]);
    const href = screen.getByLabelText('リンク先');

    await user.clear(href);
    await user.type(href, 'contents');
    expect(onPatch).not.toHaveBeenCalled();

    await user.clear(href);
    await user.type(href, '/contents');

    expect(lastItems(onPatch)[0].href).toBe('/contents');
    expect(screen.queryByText(INVALID_HREF_MESSAGE)).not.toBeInTheDocument();
  });
});

describe('LinkFields: アイコン', () => {
  it('アイコンを選ぶと onPatch へ返す', async () => {
    const { onPatch, user } = setup([item({ icon: 'list-filter' })]);

    await user.click(screen.getByRole('button', { name: 'アイコンを選ぶ' }));
    await user.click(screen.getByRole('radio', { name: '星' }));

    expect(lastItems(onPatch)[0].icon).toBe('star');
  });

  it('ピッカーは開くまで出さない（項目が増えても縦に伸びないようにする）', () => {
    setup([item(), item({ id: 'i2' })]);

    expect(screen.queryByRole('radiogroup', { name: 'アイコン' })).not.toBeInTheDocument();
  });
});
