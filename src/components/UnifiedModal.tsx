import { useContext, useEffect, useRef } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { cn } from '@/lib/utils';
import { useBrowserBackDismiss } from '@/hooks/useBrowserBackDismiss';
import { ModalBrowserBackDefaultContext } from '@/contexts/ModalBrowserBackDefaultContext';

type AnimationVariant = 'zoom' | 'fade' | 'none';

/**
 * 重なりの層。`stacked` は別の UnifiedModal の上に重ねて開く確認（削除確認など）用。
 * 同じ z のまま重ねると内側の backdrop(60) が外側のカード(70) の下に潜り、下のダイアログが暗くならない。
 * stacked は base のカードより上・中に置く Portal 部品（`z-[80]`）より下に収める
 */
type ModalLayer = 'base' | 'stacked';

const LAYER_Z: Record<ModalLayer, { backdrop: string; viewport: string }> = {
  base: { backdrop: 'z-[60]', viewport: 'z-[70]' },
  stacked: { backdrop: 'z-[72]', viewport: 'z-[74]' }
};

const ANIMATION_CLASS: Record<AnimationVariant, string> = {
  zoom: 'animate-in fade-in zoom-in-95 duration-300',
  fade: 'animate-in fade-in duration-300',
  none: ''
};

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  darkBackground?: boolean;
  blurBackground?: boolean;
  closeOnBackdropClick?: boolean;
  excludeRefs?: React.RefObject<HTMLElement | null>[];
  onOpenAutoFocus?: (event: Event) => void;
  children: React.ReactNode;
  className?: string;
  animation?: AnimationVariant;
  layer?: ModalLayer;
  /**
   * ブラウザの戻る（iOS のスワイプ戻りを含む）でこのモーダルだけを閉じる（重ねても上だけ）。
   * 既定は ModalBrowserBackDefaultContext の値（Provider が無ければ true）。
   *   - ビューアー（ContentsReadPage）は外側の useBrowserBackDismiss が履歴を積むので、Context で false にして二重に積まない
   *   - UnsavedChangesModal は false 必須: useBlocker のダイアログで積むと、blocker.proceed() の go(delta) が
   *     ガードの段に吸われて離れられなくなる
   * prop を明示すれば Context より優先する
   */
  closeOnBrowserBack?: boolean;
}

export function UnifiedModal({
  open,
  onOpenChange,
  darkBackground = true,
  blurBackground = true,
  closeOnBackdropClick = true,
  excludeRefs = [],
  onOpenAutoFocus,
  children,
  className,
  animation = 'zoom',
  layer = 'base',
  closeOnBrowserBack
}: Props) {
  const browserBackDefault = useContext(ModalBrowserBackDefaultContext);
  useBrowserBackDismiss(open && (closeOnBrowserBack ?? browserBackDefault), () =>
    onOpenChange(false)
  );
  const excludeRefsRef = useRef(excludeRefs);
  // 開く直前にフォーカスがあった要素。Radix は閉じたとき Dialog.Trigger へ戻すが、UnifiedModal は
  // open で開閉しトリガーを使わないので戻し先が無く body へ落ちる。onOpenAutoFocus の時点ではまだ
  // フォーカスが元の要素にある（FocusScope が中へ移す直前に呼ばれる）ので、ここで覚えて閉じたら戻す
  const returnFocusRef = useRef<HTMLElement | null>(null);

  const handleOpenAutoFocus = (event: Event) => {
    const active = document.activeElement;
    returnFocusRef.current =
      active instanceof HTMLElement && active !== document.body ? active : null;
    onOpenAutoFocus?.(event);
  };

  const handleCloseAutoFocus = (event: Event) => {
    const target = returnFocusRef.current;
    returnFocusRef.current = null;
    // 削除などで開いた要素が消えていたら何もしない（Radix の既定＝トリガーへ、も無いので body のまま）
    if (!target?.isConnected) return;
    event.preventDefault();
    // 戻すだけで一覧をスクロールさせない（開いた行は見えている前提）
    target.focus({ preventScroll: true });
  };
  // latest ref 同期（後続の open effect より先に宣言し、同一サイクルで新しい値を読ませる）
  useEffect(() => {
    excludeRefsRef.current = excludeRefs;
  });

  useEffect(() => {
    if (!open) return;
    const refs = excludeRefsRef.current;
    const saved = refs.map((r) => ({ el: r.current, z: r.current?.style.zIndex ?? '' }));
    refs.forEach((r) => {
      if (r.current) r.current.style.zIndex = '65';
    });
    return () => {
      saved.forEach(({ el, z }) => {
        if (el) el.style.zIndex = z;
      });
    };
  }, [open]);

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        {/* backdrop（装飾専用。閉じる判定は Content の onInteractOutside に一本化する） */}
        <div
          data-testid='unified-modal-backdrop'
          className={cn(
            'fixed inset-x-0 top-0 h-[var(--app-height)] pointer-events-none',
            LAYER_Z[layer].backdrop,
            darkBackground && 'bg-black/20',
            blurBackground && 'backdrop-blur-sm'
          )}
        />
        {/* content centering wrapper（safe-area 配慮: 横画面ノッチ被り防止） */}
        <div
          data-testid='unified-modal-viewport'
          className={cn(
            'fixed inset-x-0 top-0 h-[var(--app-height)] flex items-center justify-center pointer-events-none',
            LAYER_Z[layer].viewport,
            'pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]',
            'pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))]'
          )}
        >
          <DialogPrimitive.Content
            aria-describedby={undefined}
            data-testid='unified-modal-content'
            className={cn(
              'pointer-events-auto bg-card border border-border shadow-overlay rounded-xl',
              ANIMATION_CLASS[animation],
              className
            )}
            // 外側クリックの判定は Radix に任せる。DismissableLayer はレイヤースタックを見て
            // いるので、モーダル内の Select / Popover が開いている間はここが呼ばれない
            // （＝上位レイヤーを閉じるためのクリックでモーダルまで閉じない）
            onInteractOutside={(e) => {
              if (!closeOnBackdropClick) e.preventDefault();
            }}
            onOpenAutoFocus={handleOpenAutoFocus}
            onCloseAutoFocus={handleCloseAutoFocus}
          >
            {children}
          </DialogPrimitive.Content>
        </div>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
