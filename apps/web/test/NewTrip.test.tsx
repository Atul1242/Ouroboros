import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { mockFetch } from './fixtures';

afterEach(() => vi.unstubAllGlobals());

const TRAINS = [
  { trainNo: '99101', name: 'Chandigarh–New Delhi Fog Express', from: 'CDG', to: 'NDLS' },
  { trainNo: '99301', name: 'Early Prayagraj Express', from: 'NDLS', to: 'PRYJ' },
];

describe('New trip form', () => {
  it('disables submit with a reason when the second train leaves before you arrive', async () => {
    mockFetch({
      '/api/catalog/trains?q=': TRAINS,
      '/api/catalog/trains/99101': {
        trainNo: '99101',
        name: 'Chandigarh–New Delhi Fog Express',
        stops: [
          { code: 'CDG', arr: null, dep: '10:00', day: 0 },
          { code: 'NDLS', arr: '13:40', dep: null, day: 0 },
        ],
      },
      '/api/catalog/trains/99301': {
        trainNo: '99301',
        name: 'Early Prayagraj Express',
        stops: [
          { code: 'NDLS', arr: null, dep: '13:00', day: 0 },
          { code: 'PRYJ', arr: '20:30', dep: null, day: 0 },
        ],
      },
    });
    render(
      <MemoryRouter initialEntries={['/new']}>
        <App />
      </MemoryRouter>,
    );

    const submit = screen.getByRole('button', { name: /start watching my trip/i });
    expect(submit).toBeDisabled();
    expect(screen.getByText('Choose your first train.')).toBeInTheDocument();

    // First train via the catalog search.
    const firstTrain = document.getElementById('trip-train1')!;
    fireEvent.focus(firstTrain);
    fireEvent.change(firstTrain, { target: { value: '991' } });
    const list = await screen.findByRole('listbox');
    fireEvent.mouseDown(await within(list).findByText('99101'));

    const from = await screen.findByLabelText('From');
    await within(from).findByRole('option', { name: /CDG/ });
    fireEvent.change(from, { target: { value: 'CDG' } });
    fireEvent.change(screen.getByLabelText('Change at'), { target: { value: 'NDLS' } });

    // Second train: only trains calling at NDLS are offered.
    const secondTrain = document.getElementById('trip-train2')!;
    fireEvent.focus(secondTrain);
    const list2 = await screen.findByRole('listbox');
    fireEvent.mouseDown(await within(list2).findByText('99301'));

    expect(await screen.findByText('✖ Leaves before you arrive')).toBeInTheDocument();
    expect(screen.getByText('Second train leaves before the first arrives.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /start watching my trip/i })).toBeDisabled();
  });
});
