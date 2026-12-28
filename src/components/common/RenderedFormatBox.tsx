import { cn } from '@/lib/utils';

interface Props {
  /** 形式ラベル（「PSD」「CLIP」） */
  label: string;
  /** 箱の寸法・角丸（呼び出し側が決める） */
  className?: string;
}

/**
 * 採録の束に `<img>` で出せる画像が無い（psd / clip だけ）ときの、取り込み前の代わりの枠。
 * 種類のアイコンの枠と同じ箱に、ビューアーの未表示 PSD と同じ小さな形式バッジを置く
 * （作品画像の上ではないので `--on-art-*` ではなく通常のトークン）。取り込むと表示される
 */
export function RenderedFormatBox({ label, className }: Props) {
  return (
    <div
      data-testid='rendered-format-box'
      title={`${label}（取り込むと表示されます）`}
      className={cn(
        'flex items-center justify-center border border-border bg-muted text-muted-foreground',
        className
      )}
    >
      <span className='rounded-sm bg-background px-1.5 py-0.5 text-xs leading-none font-bold'>
        {label}
      </span>
    </div>
  );
}
