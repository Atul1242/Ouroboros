import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { App } from '../src/App';

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

describe('App shell', () => {
  it('home shows the value prop and both primary actions', () => {
    renderAt('/');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Two trains home.');
    expect(screen.getByRole('link', { name: /add my trip/i })).toHaveAttribute('href', '/new');
    expect(screen.getByRole('link', { name: /try fog replay/i })).toHaveAttribute(
      'href',
      '/replay',
    );
  });

  it('credits Open-Meteo as its licence requires', () => {
    renderAt('/');
    expect(screen.getByText(/Open-Meteo/)).toBeInTheDocument();
  });

  it('unknown routes show a way back home', () => {
    renderAt('/does-not-exist');
    expect(screen.getByRole('link', { name: /back to home/i })).toHaveAttribute('href', '/');
  });
});
