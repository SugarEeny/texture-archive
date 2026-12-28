import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { MainContentForm } from '../add-purchase/MainContentForm';
import { MainSubscriptionForm } from '../add-subscription/MainSubscriptionForm';
import { MainSocialMediaForm } from '../add-social-media/MainSocialMediaForm';

// 欄の並びだけを見るので、各欄は名前だけの部品にする
vi.mock('../add-purchase/BasicInfoSection', () => ({ BasicInfoSection: () => <p>基本</p> }));
vi.mock('../add-purchase/PublisherSeriesSection', () => ({
  PublisherSeriesSection: () => <p>シリーズ</p>
}));
vi.mock('../add-purchase/PurchaseInfoSection', () => ({ PurchaseInfoSection: () => <p>購入</p> }));
vi.mock('../add-subscription/SubscriptionInfoSection', () => ({
  SubscriptionInfoSection: () => <p>シリーズ</p>
}));
vi.mock('../add-social-media/SocialMediaInfoSection', () => ({
  SocialMediaInfoSection: () => <p>シリーズ</p>
}));
vi.mock('../add-purchase/CreatorSection', () => ({ CreatorSection: () => <p>作者</p> }));
vi.mock('../add-purchase/TagSection', () => ({ TagSection: () => <p>タグ</p> }));
vi.mock('./RelationFormSection', () => ({ RelationFormSection: () => <p>関連付け</p> }));

const props = {
  form: { formErrors: {}, relations: {} },
  masterData: {},
  compatibleContentTypes: [],
  onPriceChange: vi.fn()
};
const order = () => screen.getAllByText(/./).map((el) => el.textContent);

describe('追加フォームの関連付けの位置', () => {
  it.each([
    ['購入', MainContentForm],
    ['定額支援', MainSubscriptionForm],
    ['SNS', MainSocialMediaForm]
  ])('%sはシリーズのすぐ下に出す', (_label, Form) => {
    const Component = Form as unknown as (p: ComponentProps<'div'>) => React.ReactElement;
    render(<Component {...(props as object)} />);
    const texts = order();
    expect(texts[texts.indexOf('シリーズ') + 1]).toBe('関連付け');
  });
});
