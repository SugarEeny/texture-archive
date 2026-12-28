import type { ReactNode } from 'react';
import { ExternalLink } from 'lucide-react';

interface Props {
  href: string;
  children: ReactNode;
}

/** 別のタブで開く文字のリンク。長い URL は途中で折り返す */
export function ExternalTextLink({ href, children }: Props) {
  return (
    <a
      href={href}
      target='_blank'
      rel='noreferrer'
      className='inline-flex min-w-0 items-center gap-1 text-primary hover:underline'
    >
      <span className='min-w-0 wrap-anywhere'>{children}</span>
      <ExternalLink className='size-3.5 shrink-0' aria-hidden />
    </a>
  );
}
