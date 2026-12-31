import { BrandSpinner } from '@/components/common/BrandSpinner';
import { ViewerThumbImage } from '@/components/viewer/ViewerThumbImage';
import { cn } from '@/lib/utils';

interface Props {
  /** ファイルの一覧を引き終えるまでは null（枠とスピナーだけを出す） */
  src: string | null;
  alt: string;
  className?: string;
}

/** 元のファイルの見本 1 枚。移行元から直に読むので、出るまでスピナーを見せる */
export function SampleThumb({ src, alt, className }: Props) {
  return (
    <div
      className={cn(
        'flex aspect-square w-full items-center justify-center overflow-hidden rounded-sm border border-border bg-muted',
        className
      )}
    >
      {src === null ? (
        <BrandSpinner size={24} label={alt} className='text-muted-foreground' />
      ) : (
        <ViewerThumbImage
          src={src}
          alt={alt}
          className='size-full'
          imgClassName='size-full object-contain'
          spinnerClassName='text-muted-foreground'
        />
      )}
    </div>
  );
}
