import { RISK_STATES } from '@ouroboros/core';
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { StatusPill } from '../src/components/StatusPill';
import { copy } from '../src/copy/en';

describe('StatusPill', () => {
  it.each(RISK_STATES)('%s shows an icon and a word, not colour alone', (state) => {
    const { container } = render(<StatusPill state={state} />);
    expect(container).toHaveTextContent(copy.states[state]);
    expect(container.querySelector('svg')).not.toBeNull();
  });

  it('adds a dashed outline when data is quiet', () => {
    const { container } = render(<StatusPill state="WATCH" quiet />);
    expect(container.firstElementChild).toHaveClass('border-dashed');
  });
});
