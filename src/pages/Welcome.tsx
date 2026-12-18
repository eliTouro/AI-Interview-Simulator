import { FileAudio, Trash2, Users } from 'lucide-react';
import { useState } from 'react';
import { Button, Card } from '../components/ui';
import { api } from '../lib/api';
import { useSession } from '../lib/session';
import { useToast } from '../lib/toast';

/** A4: first-time users must accept the recording notice before Setup. */
export function Welcome() {
  const { me, refresh, signOut } = useSession();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [checked, setChecked] = useState(false);
  const first = me?.user.name.split(' ')[0];

  return (
    <section className="mx-auto max-w-xl px-4 py-12 sm:py-20">
      <p className="text-sm font-medium text-accent">Before your first interview</p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Welcome{first ? `, ${first}` : ''}. One quick notice.</h1>
      <p className="mt-3 text-muted">Please read how your recordings are handled. You only need to accept this once.</p>

      <Card className="mt-8 divide-y divide-line">
        <NoticeRow icon={<FileAudio className="size-5" />} title="Your voice and transcript are recorded and saved.">
          Each answer’s audio and its transcript are stored with your interview so you can review them in History.
        </NoticeRow>
        <NoticeRow icon={<Users className="size-5" />} title="The Interview Practice project team and the course instructor can read and hear them.">
          They use interviews to improve the product. Recordings go only to the AI services that process them and are not shared or used for anything else.
        </NoticeRow>
        <NoticeRow icon={<Trash2 className="size-5" />} title="Deleting an interview removes it from your History, but the team keeps its copy.">
          Delete hides an interview from you. It does not erase the team’s copy.
        </NoticeRow>
      </Card>

      <label className="mt-6 flex cursor-pointer items-start gap-3 rounded-xl p-1 text-[15px]">
        <input
          type="checkbox"
          className="mt-0.5 size-5 shrink-0 accent-[var(--accent)]"
          checked={checked}
          onChange={(e) => setChecked(e.target.checked)}
          data-testid="notice-checkbox"
        />
        <span>I understand that my voice and transcripts are recorded, saved, and can be reviewed by the project team and the course instructor.</span>
      </label>

      <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:items-center">
        <Button variant="ghost" onClick={() => void signOut()}>
          Sign out instead
        </Button>
        <Button
          size="lg"
          className="sm:ml-auto"
          disabled={!checked}
          loading={busy}
          data-testid="accept-notice"
          onClick={async () => {
            setBusy(true);
            try {
              await api.acceptNotice();
              await refresh();
            } catch (e) {
              toast({ kind: 'error', title: 'Could not save that', body: e instanceof Error ? e.message : undefined });
            } finally {
              setBusy(false);
            }
          }}
        >
          Accept and continue
        </Button>
      </div>
    </section>
  );
}

function NoticeRow({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-4 p-5">
      <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">{icon}</div>
      <div>
        <p className="font-medium">{title}</p>
        <p className="mt-1 text-sm text-muted">{children}</p>
      </div>
    </div>
  );
}
