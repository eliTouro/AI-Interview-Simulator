import { ChevronRight, History as HistoryIcon, Mic, PlayCircle, Star, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import type { InterviewSummary } from '../../shared/types';
import { Button, ButtonLink, Card, Dialog, EmptyState, Notice, PageLoader, StatusBadge } from '../components/ui';
import { api } from '../lib/api';
import { dateTime, lengthLabel } from '../lib/format';
import { useToast } from '../lib/toast';

export default function HistoryPage() {
  const toast = useToast();
  const [items, setItems] = useState<InterviewSummary[] | null>(null);
  const [error, setError] = useState('');
  const [params, setParams] = useSearchParams();
  const [toDelete, setToDelete] = useState<InterviewSummary | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    try {
      setError('');
      const r = await api.listInterviews();
      setItems(r.interviews);
      return r.interviews;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load your history.');
      return null;
    }
  }, []);

  useEffect(() => {
    void load().then((list) => {
      const del = params.get('delete');
      if (del && list) {
        const found = list.find((i) => i.id === del);
        if (found) setToDelete(found);
        setParams({}, { replace: true });
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load]);

  async function confirmDelete() {
    if (!toDelete) return;
    setDeleting(true);
    try {
      await api.deleteInterview(toDelete.id);
      setItems((xs) => xs?.filter((x) => x.id !== toDelete.id) ?? null);
      toast({ kind: 'success', title: 'Removed from your History' });
      setToDelete(null);
    } catch (e) {
      toast({ kind: 'error', title: 'Could not delete', body: e instanceof Error ? e.message : undefined });
    } finally {
      setDeleting(false);
    }
  }

  return (
    <section className="mx-auto max-w-4xl px-4 py-10 sm:px-6 sm:py-14">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">History</h1>
          <p className="mt-2 text-muted">Every interview you’ve done, newest first. Open one to replay your answers and read the report.</p>
        </div>
        <ButtonLink to="/setup">
          <Mic className="size-4" /> New interview
        </ButtonLink>
      </div>

      <div className="mt-8">
        {error ? (
          <Notice tone="bad" title="Couldn’t load your history">
            <p>{error}</p>
            <Button size="sm" variant="secondary" className="mt-3" onClick={() => void load()}>
              Try again
            </Button>
          </Notice>
        ) : !items ? (
          <PageLoader label="Loading your interviews…" />
        ) : items.length === 0 ? (
          <EmptyState
            icon={<HistoryIcon className="size-6" />}
            title="No interviews yet"
            body="Your practice interviews will appear here, with the transcript, the audio of each answer, and your report."
            action={<ButtonLink to="/setup">Start your first interview</ButtonLink>}
          />
        ) : (
          <ul className="space-y-3" data-testid="history-list">
            {items.map((iv) => (
              <li key={iv.id}>
                <Card className="group flex items-center gap-2 p-2 pr-3 transition hover:border-line-strong">
                  <Link
                    to={iv.status === 'in_progress' ? `/interview/${iv.id}` : `/interviews/${iv.id}`}
                    className="flex min-w-0 flex-1 items-center gap-4 rounded-xl p-3"
                  >
                    <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-surface-2 text-muted">
                      {iv.status === 'in_progress' ? <PlayCircle className="size-5 text-accent" /> : <Mic className="size-5" />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate font-medium">{iv.targetRole || 'Behavioral interview'}</p>
                        <StatusBadge status={iv.status} />
                      </div>
                      <p className="mt-0.5 text-sm text-muted">
                        {dateTime(iv.startedAt)} · {lengthLabel(iv.length)} · {iv.answers} answer{iv.answers === 1 ? '' : 's'}
                        {iv.rating ? (
                          <span className="ml-2 inline-flex items-center gap-0.5 text-warn">
                            <Star className="size-3.5 fill-current" /> {iv.rating}
                          </span>
                        ) : null}
                      </p>
                    </div>
                    <span className="hidden text-sm text-muted sm:block">{iv.status === 'in_progress' ? 'Resume' : iv.hasReport ? 'View report' : 'Open'}</span>
                    <ChevronRight className="size-5 text-faint transition group-hover:translate-x-0.5 group-hover:text-fg" />
                  </Link>
                  <button
                    onClick={() => setToDelete(iv)}
                    className="grid size-10 shrink-0 place-items-center rounded-lg text-faint hover:bg-bad-soft hover:text-bad"
                    aria-label={`Delete interview from ${dateTime(iv.startedAt)}`}
                    title="Delete"
                    data-testid="delete-interview"
                  >
                    <Trash2 className="size-4" />
                  </button>
                </Card>
              </li>
            ))}
          </ul>
        )}
      </div>

      <Dialog
        open={!!toDelete}
        title="Delete this interview from your History?"
        onClose={() => setToDelete(null)}
        actions={
          <>
            <Button variant="secondary" onClick={() => setToDelete(null)} data-autofocus>
              Cancel
            </Button>
            <Button variant="danger" loading={deleting} onClick={confirmDelete} data-testid="confirm-delete">
              Delete from History
            </Button>
          </>
        }
      >
        <p>
          {toDelete && (
            <>
              <b className="text-fg">{toDelete.targetRole || 'Behavioral interview'}</b> from {dateTime(toDelete.startedAt)} will disappear from your History.{' '}
            </>
          )}
          As explained in the recording notice, the team and the instructor keep their copy.
        </p>
      </Dialog>
    </section>
  );
}
