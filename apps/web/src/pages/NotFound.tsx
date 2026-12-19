import { Link } from 'react-router';
import { copy } from '../copy/en';

export function NotFound() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 pt-10">
      <h1 className="text-xl font-semibold">{copy.notFound.title}</h1>
      <Link to="/" className="font-semibold underline underline-offset-4">
        {copy.notFound.back}
      </Link>
    </main>
  );
}
