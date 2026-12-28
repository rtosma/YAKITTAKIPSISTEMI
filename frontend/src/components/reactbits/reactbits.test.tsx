import { describe, expect, it } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { SpotlightCard, CountUp, AnimatedContent } from './index';

describe('ReactBits & GSAP business UI primitives', () => {
  it('renders SpotlightCard children and updates overlay without re-rendering children on pointer move', () => {
    let childRenders = 0;
    const Child = () => {
      childRenders += 1;
      return <span>Test Card Content</span>;
    };
    render(
      <SpotlightCard data-testid="spotlight">
        <Child />
      </SpotlightCard>
    );
    const card = screen.getByTestId('spotlight');
    expect(card).toHaveTextContent('Test Card Content');
    expect(childRenders).toBe(1);
    fireEvent.mouseEnter(card);
    fireEvent.mouseMove(card, { clientX: 40, clientY: 20 });
    fireEvent.mouseMove(card, { clientX: 80, clientY: 60 });
    fireEvent.mouseLeave(card);
    expect(childRenders).toBe(1);
  });

  it('renders CountUp with target value, tabular-nums, and updates when target changes', () => {
    const { rerender } = render(<CountUp to={1250} formatter={(v) => `${v} L`} />);
    const el = screen.getByText('1250 L');
    expect(el).toBeInTheDocument();
    expect(el).toHaveClass('tabular-nums');

    rerender(<CountUp to={2400} formatter={(v) => `${v} L`} />);
    expect(screen.getByText('2400 L')).toBeInTheDocument();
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
