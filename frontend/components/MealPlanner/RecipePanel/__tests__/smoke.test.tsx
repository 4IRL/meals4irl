import { render, screen } from '@testing-library/react';

describe('Vitest smoke test', () => {
  it('mounts a trivial element', () => {
    render(<div>hello</div>);
    expect(screen.getByText('hello')).toBeInTheDocument();
  });
});
