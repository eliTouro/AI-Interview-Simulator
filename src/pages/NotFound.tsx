import { Compass } from 'lucide-react';
import { ButtonLink } from '../components/ui';

export function NotFound({ title = 'Page not found', body = "That address doesn't exist, or you don't have access to it." }: { title?: string; body?: string }) {
  return (
    <section className="mx-auto flex max-w-md flex-col items-center px-4 py-24 text-center">
      <div className="grid size-14 place-items-center rounded-2xl bg-surface-2 text-muted">
        <Compass className="size-6" />
      </div>
      <h1 className="mt-6 text-2xl font-semibold">{title}</h1>
      <p className="mt-2 text-muted">{body}</p>
      <div className="mt-8 flex gap-3">
        <ButtonLink to="/" variant="secondary">Home</ButtonLink>
        <ButtonLink to="/history">Your history</ButtonLink>
      </div>
    </section>
  );
}
