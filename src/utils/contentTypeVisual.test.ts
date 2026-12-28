import { describe, it, expect } from 'vitest';
import {
  Video,
  Headphones,
  Image,
  BookOpenText,
  Files,
  Newspaper,
  FileQuestionMark
} from 'lucide-react';
import {
  getContentTypeIcon,
  getContentTypePlaceholderClasses,
  getContentTypeLabel,
  getContentTypeGradientClass
} from './contentTypeVisual';

describe('getContentTypeIcon', () => {
  it.each([
    ['video', Video],
    ['audio', Headphones],
    ['voice', Headphones],
    ['manga', Image],
    ['cg', Image],
    ['image', Image],
    ['novel', BookOpenText],
    ['files', Files],
    ['article', Newspaper]
  ] as const)('%s は対応する種別アイコンを返す', (typeId, expected) => {
    expect(getContentTypeIcon(typeId)).toBe(expected);
  });

  it('未登録の id は FileQuestionMark を返す', () => {
    expect(getContentTypeIcon('unknown-type')).toBe(FileQuestionMark);
  });

  it('undefined は FileQuestionMark を返す', () => {
    expect(getContentTypeIcon(undefined)).toBe(FileQuestionMark);
  });
});

describe('getContentTypePlaceholderClasses', () => {
  it('同じ group (image) の manga と cg は同じ配色を返す', () => {
    expect(getContentTypePlaceholderClasses('manga')).toEqual(
      getContentTypePlaceholderClasses('cg')
    );
  });

  it('異なる group (video と audio) は異なる配色を返す', () => {
    expect(getContentTypePlaceholderClasses('video')).not.toEqual(
      getContentTypePlaceholderClasses('audio')
    );
  });

  it('themed tone は gradient と icon クラスを持つ', () => {
    const classes = getContentTypePlaceholderClasses('video', 'themed');
    expect(classes.gradient).toContain('from-blue-500');
    expect(classes.icon).toContain('text-blue-600');
    expect(classes.icon).toContain('dark:text-blue-400');
  });

  it('dark tone は themed tone と異なる配色を返す（常時ダークな Viewer chrome 向け）', () => {
    const themed = getContentTypePlaceholderClasses('video', 'themed');
    const dark = getContentTypePlaceholderClasses('video', 'dark');
    expect(dark).not.toEqual(themed);
  });

  it('tone 未指定は themed 扱いになる', () => {
    expect(getContentTypePlaceholderClasses('video')).toEqual(
      getContentTypePlaceholderClasses('video', 'themed')
    );
  });

  it('未登録 id はニュートラルな配色にフォールバックする（themed）', () => {
    const classes = getContentTypePlaceholderClasses('unknown-type', 'themed');
    expect(classes.icon).toContain('text-muted-foreground');
  });

  it('未登録 id はニュートラルな配色にフォールバックする（dark）', () => {
    const classes = getContentTypePlaceholderClasses('unknown-type', 'dark');
    expect(classes.icon).toContain('text-white');
  });
});

describe('article の配色', () => {
  it('themed / dark とも他グループと区別でき、未知配色ではない', () => {
    for (const tone of ['themed', 'dark'] as const) {
      const a = getContentTypePlaceholderClasses('article', tone);
      expect(a.gradient).toContain('orange');
      expect(a).not.toEqual(getContentTypePlaceholderClasses('novel', tone));
      expect(a).not.toEqual(getContentTypePlaceholderClasses(undefined, tone));
    }
  });
});

describe('getContentTypeGradientClass', () => {
  it('bg-gradient-to-br と種別配色の gradient クラスを含む', () => {
    const classes = getContentTypeGradientClass('video');
    expect(classes).toContain('bg-gradient-to-br');
    expect(classes).toContain('from-blue-500/15');
  });

  it.each(['video', 'novel', 'unknown-type'] as const)(
    '%s は getContentTypePlaceholderClasses の gradient と同じ配色になる（サムネなし時と一致させる契約）',
    (typeId) => {
      const gradient = getContentTypePlaceholderClasses(typeId).gradient;
      const classes = getContentTypeGradientClass(typeId);
      for (const part of gradient.split(' ')) {
        expect(classes).toContain(part);
      }
    }
  );

  it('tone=dark は themed と異なる配色を返す', () => {
    const themed = getContentTypeGradientClass('video', 'themed');
    const dark = getContentTypeGradientClass('video', 'dark');
    expect(dark).not.toBe(themed);
  });
});

describe('getContentTypeLabel', () => {
  it.each([
    ['video', '動画'],
    ['audio', '音声'],
    ['voice', '音声'],
    ['manga', '画像'],
    ['novel', '文章'],
    ['files', 'ファイル'],
    ['article', '記事']
  ] as const)('%s は「%s」を返す', (typeId, expected) => {
    expect(getContentTypeLabel(typeId)).toBe(expected);
  });

  it('未登録 id は「コンテンツ」を返す', () => {
    expect(getContentTypeLabel('unknown-type')).toBe('作品');
  });

  it('undefined は「コンテンツ」を返す', () => {
    expect(getContentTypeLabel(undefined)).toBe('作品');
  });
});
