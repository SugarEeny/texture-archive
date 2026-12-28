import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import type { ComponentProps } from 'react';
import { EntitySuggestionsContext } from '../../contexts/EntitySuggestionsContext';
import { SubscriptionAuthorField } from './SubscriptionAuthorField';

type FieldProps = ComponentProps<typeof SubscriptionAuthorField>;

function renderField(props: Partial<FieldProps> = {}) {
  render(
    <EntitySuggestionsContext.Provider
      value={{
        creators: [],
        publishers: [],
        series: [],
        isLoaded: true,
        seriesLoaded: true,
        refresh: vi.fn()
      }}
    >
      <SubscriptionAuthorField
        authorName=''
        setAuthorName={vi.fn()}
        onSelectAuthor={vi.fn()}
        contentTypeId='manga'
        contentTypes={[]}
        {...props}
      />
    </EntitySuggestionsContext.Provider>
  );
}

describe('SubscriptionAuthorField の一覧から選ぶモーダルの層', () => {
  it("pickerLayer='stacked' なら重ね層で開く", async () => {
    renderField({ pickerLayer: 'stacked' });
    await userEvent.click(screen.getByRole('button', { name: '一覧から選ぶ' }));
    expect(await screen.findByTestId('unified-modal-backdrop')).toHaveClass('z-[72]');
  });

  it('省略時は今まで通りの層', async () => {
    renderField();
    await userEvent.click(screen.getByRole('button', { name: '一覧から選ぶ' }));
    expect(await screen.findByTestId('unified-modal-backdrop')).toHaveClass('z-[60]');
  });
});
