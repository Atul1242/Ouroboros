import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { AT_RISK_VIEW, mockFetch } from './fixtures';

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe('Trip page', () => {
  it('renders an AT_RISK trip: status, chance, reason, timeline, options, alerts, banner', async () => {
    const fetchMock = mockFetch({ '/api/trips/trip-123': AT_RISK_VIEW });
    render(
      <MemoryRouter initialEntries={['/trip/trip-123?t=view-abc']}>
        <App />
      </MemoryRouter>,
    );

    expect((await screen.findAllByText('At risk')).length).toBeGreaterThan(0);
    expect(document.querySelector('[data-state="AT_RISK"]')).toHaveTextContent('At risk');
    expect(screen.getByText('42% chance you make it')).toBeInTheDocument();
    expect(screen.getByText(/74 min late and fog is thick/)).toBeInTheDocument();
    expect(screen.getByText('Last heard: 12 min ago')).toBeInTheDocument();
    expect(screen.getByText(/Simulated · Fog Replay/)).toBeInTheDocument();
    expect(screen.getByText(/Check your inbox and confirm the AWS email/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Your next options' })).toBeInTheDocument();
    expect(screen.getByText(/99203 · dep 16:25/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Alerts sent' })).toBeInTheDocument();
    // Scheduled arrival 13:40, expected 14:54 (IST).
    expect(screen.getAllByText('14:54').length).toBeGreaterThan(0);
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/trips/trip-123?t=view-abc',
      expect.objectContaining({ method: 'GET' }),
    );
  });

  it('asks for the access code when the link has none', () => {
    mockFetch({});
    render(
      <MemoryRouter initialEntries={['/trip/trip-123']}>
        <App />
      </MemoryRouter>,
    );
    expect(screen.getByText(/missing its access code/)).toBeInTheDocument();
  });
});
