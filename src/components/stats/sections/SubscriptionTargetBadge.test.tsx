import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { SubscriptionTargetBadge } from './SubscriptionTargetBadge';
import { subscriptionTargetLabel } from './subscriptionTarget';

describe('subscriptionTargetLabel', () => {
  it('契約対象の種別を日本語にする', () => {
    expect(subscriptionTargetLabel('plan')).toBe('プラン');
    expect(subscriptionTargetLabel('platform')).toBe('プラットフォーム');
  });
});

describe('SubscriptionTargetBadge', () => {
  it('種別のラベルを出す', () => {
    render(<SubscriptionTargetBadge kind='platform' />);

    expect(screen.getByText('プラットフォーム')).toBeInTheDocument();
  });

  it('凹み面のトークンで塗る（行の主役は対象名なので沈ませる）', () => {
    render(<SubscriptionTargetBadge kind='plan' />);

    expect(screen.getByText('プラン').className).toContain('bg-muted');
  });
});
