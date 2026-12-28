import React from 'react';
import { Menu } from 'lucide-react';

interface HeaderProps {
  onMenuClick: () => void;
  /** ハンバーガーを出すか。ボトムタブバーが出ている間は「メニュー」タブが同じ役割を持つ */
  showMenuButton?: boolean;
  leftContent?: React.ReactNode;
  centerContent?: React.ReactNode;
  rightContent?: React.ReactNode[];
  className?: string;
  style?: React.CSSProperties;
}

const Header: React.FC<HeaderProps> = ({
  onMenuClick,
  showMenuButton = true,
  leftContent,
  centerContent,
  rightContent,
  className,
  style
}) => {
  return (
    <header
      className={`relative bg-card text-card-foreground border-b border-border w-full pt-[env(safe-area-inset-top)] ${className || ''}`}
      style={style}
    >
      <div
        data-testid='header-content-row'
        className='h-16 flex items-center gap-2'
        style={{
          paddingLeft: 'calc(max(1.25rem, env(safe-area-inset-left)))',
          paddingRight: 'calc(max(1.25rem, env(safe-area-inset-right)))'
        }}
      >
        {/* 左の中身（SP のパンくず）は長いと畳むので縮められるようにする。centerContent とは排他の想定 */}
        <div
          className={
            leftContent ? 'flex min-w-0 flex-1 items-center' : 'flex shrink-0 items-center'
          }
        >
          {showMenuButton && (
            <button
              // ヘッダーの高さ 64px に対しコントロールは 36px。上下 14px で釣り合う（§7.1）
              className='mr-2 flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full border-none bg-transparent text-muted-foreground transition-colors hover:bg-accent lg:mr-4'
              onClick={onMenuClick}
              aria-label='サイドバーを切り替え'
            >
              <Menu size={24} strokeWidth={1.5} />
            </button>
          )}
          {leftContent && (
            <div data-testid='header-left' className='flex min-w-0 flex-1 items-center'>
              {leftContent}
            </div>
          )}
        </div>
        {centerContent && (
          <div
            data-testid='header-center'
            className='flex-1 flex items-center justify-center min-w-0'
          >
            {centerContent}
          </div>
        )}
        <div className='flex items-center gap-2 ml-auto min-w-0'>
          {centerContent && !!rightContent?.length && (
            <div data-testid='header-divider' className='w-px h-8 bg-border' />
          )}
          {rightContent?.map((node, i) => (
            <React.Fragment key={i}>{node}</React.Fragment>
          ))}
        </div>
      </div>
    </header>
  );
};

export default Header;
