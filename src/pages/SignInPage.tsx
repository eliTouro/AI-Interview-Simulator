import { Lock } from 'lucide-react';
import { GoogleSignIn } from '../components/SignIn';

/** Shown in place of any protected page when signed out. No content is revealed. */
export function SignInPage() {
  return (
    <section className="mx-auto flex max-w-md flex-col items-center px-4 py-20 text-center sm:py-28">
      <div className="grid size-14 place-items-center rounded-2xl bg-accent-soft text-accent">
        <Lock className="size-6" />
      </div>
      <h1 className="mt-6 text-3xl font-semibold tracking-tight">Sign in to continue</h1>
      <p className="mt-3 text-muted">
        Interview Practice saves your interviews so you can review them later. Sign in with any Google account. It takes one click.
      </p>
      <div className="mt-8 flex justify-center">
        <GoogleSignIn />
      </div>
    </section>
  );
}
