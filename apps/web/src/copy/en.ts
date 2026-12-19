/** All user-facing strings live here (RULES.md §4 React). Hindi goes in hi.ts if P2 ships. */
export const copy = {
  brand: 'Ouroboros',
  home: {
    headlineLines: ['Two trains home.', 'Fog on the line.'],
    sub: "We'll tell you if you'll make your connection, and your next train if you won't.",
    addTrip: 'Add my trip',
    tryReplay: 'Try Fog Replay (2 min)',
    howTitle: 'How it works',
    steps: [
      'Enter both trains',
      'We watch them through the fog',
      "Email if it's at risk, with your next train",
    ],
  },
  notFound: {
    title: 'Page not found',
    back: 'Back to home',
  },
  footer: {
    weather: 'Weather data by Open-Meteo.com (CC BY 4.0)',
    stations: 'Station data: datameet/railways (CC0)',
    apiOnline: 'Service online',
    apiOffline: 'Service unreachable',
  },
} as const;
