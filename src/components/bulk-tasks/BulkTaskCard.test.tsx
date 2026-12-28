import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { FileCode } from 'lucide-react';
import { BulkTaskCard } from './BulkTaskCard';

describe('BulkTaskCard', () => {
  it('アイコン・タイトル・説明・本文・フッターを描く', () => {
    const { container } = render(
      <BulkTaskCard
        icon={FileCode}
        title='ComicInfo.xml の一括書き込み'
        description='DB の内容から組み立てて書き込みます。'
        footer={<div>FOOTER</div>}
      >
        <div>CHILDREN</div>
      </BulkTaskCard>
    );

    expect(container.querySelector('svg')).not.toBeNull();
    expect(screen.getByText('ComicInfo.xml の一括書き込み')).toBeInTheDocument();
    expect(screen.getByText('DB の内容から組み立てて書き込みます。')).toBeInTheDocument();
    expect(screen.getByText('CHILDREN')).toBeInTheDocument();
    expect(screen.getByText('FOOTER')).toBeInTheDocument();
  });

  it('badge.active なら primary-soft、既定なら muted', () => {
    const { rerender } = render(
      <BulkTaskCard
        icon={FileCode}
        title='t'
        description='d'
        badge={{ label: '実行中', active: true }}
        footer={null}
      >
        <div />
      </BulkTaskCard>
    );
    expect(screen.getByText('実行中')).toHaveClass('bg-primary-soft', 'text-primary');

    rerender(
      <BulkTaskCard
        icon={FileCode}
        title='t'
        description='d'
        badge={{ label: '未書き込み 4 件' }}
        footer={null}
      >
        <div />
      </BulkTaskCard>
    );
    expect(screen.getByText('未書き込み 4 件')).toHaveClass('bg-muted', 'text-muted-foreground');
  });

  it('badge を省略すると描かない', () => {
    render(
      <BulkTaskCard icon={FileCode} title='t' description='d' footer={null}>
        <div />
      </BulkTaskCard>
    );
    expect(screen.queryByText(/実行中|未書き込み/)).not.toBeInTheDocument();
  });
});
