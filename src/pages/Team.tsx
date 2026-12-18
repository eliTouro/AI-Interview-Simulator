import { CheckCircle2, ChevronRight, CircleDollarSign, Download, PlayCircle, Search, ShieldCheck, Star, Trash2, XCircle } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import type { InterviewStatus, InterviewSummary, TeamSummary } from '../../shared/types';
import { Button, Card, EmptyState, Notice, PageLoader, Pill, StatusBadge } from '../components/ui';
import { api } from '../lib/api';
import { useToast } from '../lib/toast';
import { dateTime, usd } from '../lib/format';

type Filter = 'all' | InterviewStatus | 'deleted';

export default function TeamPage() {
  const [data, setData] = useState<{ summary: TeamSummary; interviews: InterviewSummary[] } | null>(null);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [exporting, setExporting] = useState<string | null>(null);
  const toast = useToast();

  // T2: one button exports every interview (no audio) as a single JSON file.
  async function exportAll() {
    setExporting('…');
    try {
      const interviews: unknown[] = [];
      let offset: number | null = 0;
      let meta = { exportedAt: '', promptVersion: '', total: 0 };
      while (offset !== null) {
        const page = await api.exportPage(offset);
        meta = { exportedAt: meta.exportedAt || page.exportedAt, promptVersion: page.promptVersion, total: page.total };
        interviews.push(...page.interviews);
        setExporting(`${interviews.length} of ${page.total}`);
        offset = page.next;
      }
      const file = new Blob([JSON.stringify({ ...meta, note: 'Audio is not included.', interviews }, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(file);
      a.download = `interviews-export-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    } catch (e) {
      toast({ kind: 'error', title: 'Export failed', body: e instanceof Error ? e.message : 'Please try again.' });
    } finally {
      setExporting(null);
    }
  }

  const load = () =>
    api
      .team()
      .then((d) => {
        setData(d);
        setError('');
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load Team view.'));
  useEffect(() => {
    void load();
  }, []);

  const rows = useMemo(() => {
    if (!data) return [];
    const needle = q.trim().toLowerCase();
    return data.interviews.filter((iv) => {
      if (filter === 'deleted' ? !iv.deletedByUser : filter !== 'all' && iv.status !== filter) return false;
      if (!needle) return true;
      return [iv.ownerEmail, iv.ownerName, iv.targetRole].some((s) => s.toLowerCase().includes(needle));
    });
  }, [data, q, filter]);

  return (
    <section className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <Pill tone="accent">
            <ShieldCheck className="size-3.5" /> Team &amp; instructor only
          </Pill>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">Team view</h1>
          <p className="mt-2 max-w-2xl text-muted">Every user’s interviews, including failed ones and ones users deleted. Open any interview for its transcript, audio, report, rating and AI call log.</p>
        </div>
        <Button variant="secondary" onClick={() => void exportAll()} loading={exporting !== null} data-testid="export">
          <Download className="size-4" /> {exporting ? `Exporting ${exporting}…` : 'Export all (JSON, no audio)'}
        </Button>
      </div>

      {error && (
        <div className="mt-8">
          <Notice tone="bad" title="Couldn’t load Team view">
            <p>{error}</p>
            <Button size="sm" variant="secondary" className="mt-3" onClick={() => void load()}>
              Try again
            </Button>
          </Notice>
        </div>
      )}
      {!data && !error && <PageLoader label="Loading every interview…" />}

      {data && (
        <>
          <div className="mt-8 grid grid-cols-2 gap-3 lg:grid-cols-5" data-testid="team-summary">
            <Tile icon={<PlayCircle className="size-4" />} label="Started" value={data.summary.started} />
            <Tile icon={<CheckCircle2 className="size-4" />} label="Completed" value={data.summary.completed} sub={`${data.summary.endedEarly} ended early`} />
            <Tile icon={<XCircle className="size-4" />} label="Failed" value={data.summary.failed} />
            <Tile icon={<Star className="size-4" />} label="Avg. report rating" value={data.summary.averageRating ?? '—'} sub={`${data.summary.ratingsCount} rating${data.summary.ratingsCount === 1 ? '' : 's'}`} />
            <Tile icon={<CircleDollarSign className="size-4" />} label="Avg. AI cost / interview" value={usd(data.summary.averageCostUsd)} sub="estimated" />
          </div>

          <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search by email, name or role"
                aria-label="Search interviews"
                className="h-11 w-full rounded-xl border border-line-strong bg-surface-2 pl-9 pr-3 text-[15px] outline-none focus:border-accent focus:ring-4 focus:ring-accent-soft"
              />
            </div>
            <div className="flex gap-1 overflow-x-auto rounded-xl border border-line p-1">
              {(['all', 'completed', 'ended_early', 'failed', 'in_progress', 'deleted'] as Filter[]).map((f) => (
                <button
                  key={f}
                  onClick={() => setFilter(f)}
                  className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-sm ${filter === f ? 'bg-surface-2 font-medium text-fg' : 'text-muted hover:text-fg'}`}
                >
                  {{ all: 'All', completed: 'Completed', ended_early: 'Ended early', failed: 'Failed', in_progress: 'In progress', deleted: 'Deleted' }[f]}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4">
            {rows.length === 0 ? (
              <EmptyState icon={<Search className="size-6" />} title="No interviews match" body="Try a different search or filter." />
            ) : (
              <Card className="overflow-hidden">
                <ul className="divide-y divide-line" data-testid="team-list">
                  {rows.map((iv) => (
                    <li key={iv.id}>
                      <Link to={`/team/interviews/${iv.id}`} className="group flex items-center gap-4 px-4 py-3.5 hover:bg-surface-2 sm:px-5">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="truncate font-medium">{iv.ownerName}</p>
                            <span className="truncate text-sm text-muted">{iv.ownerEmail}</span>
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted">
                            <StatusBadge status={iv.status} />
                            {iv.deletedByUser && (
                              <Pill tone="bad">
                                <Trash2 className="size-3" /> Deleted by user
                              </Pill>
                            )}
                            <span>{iv.targetRole || 'No role'}</span>
                            <span>·</span>
                            <span>{dateTime(iv.startedAt)}</span>
                          </div>
                        </div>
                        <div className="hidden text-right text-sm sm:block">
                          <p className="tabular-nums">{iv.answers} answer{iv.answers === 1 ? '' : 's'}</p>
                          <p className="text-faint">
                            {usd(iv.aiCostUsd)}
                            {iv.rating ? ` · ★ ${iv.rating}` : ''}
                          </p>
                        </div>
                        <ChevronRight className="size-5 text-faint group-hover:text-fg" />
                      </Link>
                    </li>
                  ))}
                </ul>
              </Card>
            )}
          </div>
        </>
      )}
    </section>
  );
}

function Tile({ icon, label, value, sub }: { icon: ReactNode; label: string; value: ReactNode; sub?: string }) {
  return (
    <Card className="p-4">
      <p className="flex items-center gap-1.5 text-xs font-medium text-faint">
        {icon} {label}
      </p>
      <p className="mt-2 text-2xl font-semibold tabular-nums">{value}</p>
      {sub && <p className="text-xs text-muted">{sub}</p>}
    </Card>
  );
}
