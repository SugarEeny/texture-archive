import type { ComponentType } from 'react';
import type { Options } from 'react-markdown';

/**
 * react-markdown + remark-gfm の窓口。動的 import で記事ルート専用の chunk に閉じ込める。
 *
 * 閲覧ページも編集ページのプレビューも `route.lazy` なので静的 import でも entry には
 * 入らないが、その保証は「消費側が全員 lazy ページであること」に依存する。将来
 * ダッシュボードのウィジェットや詳細ページのインラインプレビューから使われた瞬間に
 * entry へ漏れるため、保証をレンダラ側に閉じておく（loadDocument と同じ前例）。
 *
 * **rehype-raw は入れない**。react-markdown は Markdown を DOM 文字列でなく React 要素として
 * 組み立てるので、rehype-raw が無ければ本文中の生 HTML はテキストとしてエスケープされる。
 * 結果としてサニタイザが不要になる（本文は外部ツールからも投入されるため、
 * サニタイズ設定のミスが実害になる構図をそもそも作らない）。
 */
export interface MarkdownModule {
  Markdown: ComponentType<Options>;
  remarkPlugins: NonNullable<Options['remarkPlugins']>;
}

let cache: Promise<MarkdownModule> | null = null;

/** import を先行発行する。同一モジュールは同一 Promise を共有する */
export function preloadMarkdown(): Promise<MarkdownModule> {
  if (!cache) {
    const p = Promise.all([import('react-markdown'), import('remark-gfm')]).then(([md, gfm]) => ({
      Markdown: md.default,
      remarkPlugins: [gfm.default]
    }));
    // chunk 読み込み失敗時に再試行できるよう、失敗した Promise はキャッシュに残さない
    p.catch(() => {
      cache = null;
    });
    cache = p;
  }
  return cache;
}

/** テスト専用。モジュールレベルキャッシュを持つのでテスト間で持ち越さない */
export function resetMarkdownModuleForTest(): void {
  cache = null;
}
