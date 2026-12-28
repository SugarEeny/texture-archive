import type { Components } from 'react-markdown';
import type { TaResolveContext } from '../../utils/markdown/resolveTaRef';
import { MarkdownMedia } from './MarkdownMedia';
import { MarkdownLink } from './MarkdownLink';

/**
 * 記事本文の要素ごとのスタイル。
 *
 * `@tailwindcss/typography`（prose）は未導入で、導入もしない。第三者の prose は
 * このリポジトリのサーフェストークン（bg-card / bg-muted / border）を知らないので
 * ダークモードで浮く。要素数は多くないので明示で書く。
 */
export function buildMarkdownComponents(ctx: TaResolveContext): Components {
  return {
    h1: ({ children }) => <h1 className='text-2xl font-bold mt-10 mb-4 first:mt-0'>{children}</h1>,
    h2: ({ children }) => (
      <h2 className='text-xl font-bold mt-8 mb-3 pb-2 border-b border-border first:mt-0'>
        {children}
      </h2>
    ),
    h3: ({ children }) => <h3 className='text-lg font-bold mt-6 mb-2 first:mt-0'>{children}</h3>,
    h4: ({ children }) => <h4 className='text-base font-bold mt-5 mb-2'>{children}</h4>,
    h5: ({ children }) => <h5 className='text-sm font-bold mt-4 mb-2'>{children}</h5>,
    h6: ({ children }) => (
      <h6 className='text-sm font-bold text-muted-foreground mt-4 mb-2'>{children}</h6>
    ),
    p: ({ children }) => <p className='my-4 leading-relaxed'>{children}</p>,
    ul: ({ children }) => <ul className='my-4 pl-6 list-disc space-y-1'>{children}</ul>,
    ol: ({ children }) => <ol className='my-4 pl-6 list-decimal space-y-1'>{children}</ol>,
    li: ({ children }) => <li className='leading-relaxed'>{children}</li>,
    blockquote: ({ children }) => (
      <blockquote className='my-4 pl-4 border-l-2 border-border text-muted-foreground'>
        {children}
      </blockquote>
    ),
    hr: () => <hr className='my-8 border-border' />,
    strong: ({ children }) => <strong className='font-bold'>{children}</strong>,
    em: ({ children }) => <em className='italic'>{children}</em>,
    del: ({ children }) => <del className='line-through text-muted-foreground'>{children}</del>,
    code: ({ children }) => (
      <code className='px-1.5 py-0.5 rounded-sm bg-muted text-sm font-mono'>{children}</code>
    ),
    // 横に長いコードは本文を押し広げず、この箱の中だけでスクロールさせる
    pre: ({ children }) => (
      <pre className='my-4 p-4 rounded-lg bg-muted overflow-x-auto text-sm'>{children}</pre>
    ),
    // テーブルも同じ理由で単独の overflow コンテナに入れる
    table: ({ children }) => (
      <div className='my-4 overflow-x-auto'>
        <table className='w-full text-sm border-collapse'>{children}</table>
      </div>
    ),
    th: ({ children }) => (
      <th className='px-3 py-2 text-left font-bold border border-border bg-muted'>{children}</th>
    ),
    td: ({ children }) => <td className='px-3 py-2 border border-border'>{children}</td>,
    img: ({ src, alt }) => (
      <MarkdownMedia src={typeof src === 'string' ? src : undefined} alt={alt} ctx={ctx} />
    ),
    a: ({ href, children }) => (
      <MarkdownLink href={href} ctx={ctx}>
        {children}
      </MarkdownLink>
    )
  };
}
