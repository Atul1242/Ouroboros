import { Link, Route, Routes } from 'react-router';
import { Footer } from './components/Footer';
import { DemoBanner, DemoInbox } from './demo/DemoParts';
import { IS_DEMO } from './demo/installDemo';
import { copy } from './copy/en';
import { Home } from './pages/Home';
import { NewTrip } from './pages/NewTrip';
import { NotFound } from './pages/NotFound';
import { Replay } from './pages/Replay';
import { Trip } from './pages/Trip';

export function App() {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="bg-ink-900 px-4 py-3">
        <Link to="/" className="inline-flex items-center gap-2 font-semibold text-fog-50">
          <img
            src={`${import.meta.env.BASE_URL}favicon.svg`}
            alt=""
            className="size-6 rounded-full bg-fog-50 p-0.5"
          />
          {copy.brand}
        </Link>
      </header>
      {IS_DEMO && <DemoBanner />}
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/new" element={<NewTrip />} />
        <Route path="/replay" element={<Replay />} />
        <Route path="/trip/:tripId" element={<Trip />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
      {IS_DEMO && <DemoInbox />}
      <Footer />
    </div>
  );
}
