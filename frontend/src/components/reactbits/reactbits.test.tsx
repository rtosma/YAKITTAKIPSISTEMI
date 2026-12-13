import { describe, expect, it } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { SpotlightCard, CountUp, AnimatedContent } from './index';

describe('ReactBits & GSAP business UI primitives', () => {
  it('renders SpotlightCard children and handles pointer hover safely', () => {
    render(
      <SpotlightCard data-testid="spotlight">
        <span>Test Card Content</span>
      </SpotlightCard>
    );
    const card = screen.getByTestId('spotlight');
    expect(card).toHaveTextContent('Test Card Content');
    fireEvent.mouseEnter(card);
    fireEvent.mouseMove(card, { clientX: 40, clientY: 20 });
    fireEvent.mouseLeave(card);
  });

  it('renders CountUp with target value, tabular-nums, and custom formatter', () => {
    render(<CountUp to={1250} formatter={(v) => `${v} L`} />);
    const el = screen.getByText('1250 L');
    expect(el).toBeInTheDocument();
    expect(el).toHaveClass('tabular-nums');
  });

  it('renders AnimatedContent wrapper children cleanly', () => {
    render(
      <AnimatedContent distance={8}>
        <p>Animated Body</p>
      </AnimatedContent>
    );
    expect(screen.getByText('Animated Body')).toBeInTheDocument();
  });
});
