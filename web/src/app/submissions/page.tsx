"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAccount } from "wagmi";

type Submission = {
  id: string;
  bounty_id: string;
  bounty_title: string;
  title: string;
  description: string;
  proof: string;
  reward: string | null;
  status: string;
  submitted_at: string;
  submission_tx_hash: string | null;
};

function statusStyle(status: string) {
  const value = status.toLowerCase();

  if (value.includes("shortlist") || value.includes("winner") || value.includes("approv")) {
    return "border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-400/20 dark:bg-indigo-400/10 dark:text-indigo-300";
  }

  if (value.includes("reject")) {
    return "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-400/20 dark:bg-rose-400/10 dark:text-rose-300";
  }

  if (value.includes("paid") || value.includes("complete")) {
    return "border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-400/20 dark:bg-violet-400/10 dark:text-violet-300";
  }

  return "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-400/20 dark:bg-amber-400/10 dark:text-amber-300";
}

export default function SubmissionsPage() {
  const { address, isConnected } = useAccount();

  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    if (!address) {
      setSubmissions([]);
      setLoading(false);
      setError("");
      return;
    }

    let cancelled = false;

    async function loadSubmissions() {
      setLoading(true);
      setError("");

      try {
        const response = await fetch(
          `/api/submissions?wallet=${encodeURIComponent(address!)}`,
          { cache: "no-store" }
        );

        const result = await response.json();

        if (!response.ok) {
          throw new Error(result.error || "Unable to load submissions.");
        }

        if (!cancelled) {
          setSubmissions(result.submissions ?? []);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load your submissions. Please try again."
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadSubmissions();

    return () => {
      cancelled = true;
    };
  }, [address, refreshKey]);

  const pendingCount = submissions.filter((item) => {
    const status = item.status.toLowerCase();
    return !status.includes("reject") &&
      !status.includes("paid") &&
      !status.includes("complete") &&
      !status.includes("winner");
  }).length;

  const shortlistedCount = submissions.filter((item) => {
    const status = item.status.toLowerCase();
    return status.includes("shortlist") || status.includes("winner");
  }).length;

  const completedCount = submissions.filter((item) => {
    const status = item.status.toLowerCase();
    return status.includes("paid") || status.includes("complete");
  }).length;

  return (
    <main className="naro-main">
      <div className="mx-auto w-full max-w-5xl">
        <section className="mb-8">
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-[var(--muted)]">
            <span>Contributor workspace</span>
            <span className="h-1 w-1 rounded-full bg-[var(--muted)]" />
            <span className="text-[var(--accent)]">Naro</span>
          </div>

          <div className="mt-3 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h1 className="text-3xl font-bold tracking-tight text-[var(--foreground)] sm:text-4xl">
                My submissions
              </h1>
              <p className="mt-3 max-w-xl text-sm leading-6 text-[var(--muted)]">
                Keep track of your bounty entries, review progress, and potential rewards.
              </p>
            </div>

            <Link
              href="/"
              className="inline-flex w-fit items-center justify-center rounded-xl bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:opacity-90"
            >
              Explore bounties <span className="ml-2">↗</span>
            </Link>
          </div>

          {isConnected && address && (
            <div className="mt-5 inline-flex max-w-full items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2">
              <span className="h-2 w-2 shrink-0 rounded-full bg-indigo-500" />
              <span className="text-xs text-[var(--muted)]">Connected wallet</span>
              <span className="truncate font-mono text-xs text-[var(--foreground)]">
                {address}
              </span>
            </div>
          )}
        </section>

        {!isConnected ? (
          <section className="naro-surface rounded-2xl border border-dashed p-8 text-center sm:p-12">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-2xl text-[var(--accent)]">
              ◈
            </div>
            <h2 className="mt-5 text-lg font-bold text-[var(--foreground)]">
              Connect your wallet
            </h2>
            <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-[var(--muted)]">
              Connect the wallet you used to submit work. Your submissions will appear here.
            </p>
            <Link
              href="/"
              className="mt-6 inline-flex rounded-xl border border-[var(--border)] px-5 py-3 text-sm font-semibold text-[var(--foreground)] transition hover:bg-[var(--surface-hover)]"
            >
              Return to Naro
            </Link>
          </section>
        ) : loading ? (
          <section className="naro-surface rounded-2xl p-10 text-center">
            <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-[var(--border)] border-t-[var(--accent)]" />
            <p className="mt-4 text-sm text-[var(--muted)]">
              Loading your submissions…
            </p>
          </section>
        ) : error ? (
          <section className="rounded-2xl border border-rose-300/50 bg-rose-50 p-6 dark:border-rose-400/20 dark:bg-rose-400/5">
            <h2 className="font-semibold text-rose-800 dark:text-rose-300">
              Could not load submissions
            </h2>
            <p className="mt-2 break-words text-sm leading-6 text-rose-700 dark:text-rose-200">
              {error}
            </p>
            <button
              onClick={() => setRefreshKey((value) => value + 1)}
              className="mt-4 rounded-xl bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-white transition hover:opacity-90"
            >
              Try again
            </button>
          </section>
        ) : (
          <>
            <section className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                { label: "Total entries", value: submissions.length },
                { label: "Awaiting review", value: pendingCount },
                { label: "Shortlisted", value: shortlistedCount },
                { label: "Completed", value: completedCount },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="naro-surface rounded-2xl p-4 sm:p-5"
                >
                  <p className="text-xs font-medium text-[var(--muted)]">
                    {stat.label}
                  </p>
                  <p className="mt-2 text-2xl font-bold tabular-nums text-[var(--foreground)]">
                    {stat.value}
                  </p>
                </div>
              ))}
            </section>

            {submissions.length === 0 ? (
              <section className="naro-surface rounded-2xl border border-dashed p-8 text-center sm:p-12">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-2xl text-[var(--accent)]">
                  ↗
                </div>
                <h2 className="mt-5 text-lg font-bold text-[var(--foreground)]">
                  No submissions yet
                </h2>
                <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-[var(--muted)]">
                  Your confirmed Naro submissions will appear here once you enter a bounty.
                </p>
                <Link
                  href="/"
                  className="mt-6 inline-flex rounded-xl bg-[var(--accent)] px-5 py-3 text-sm font-semibold text-white transition hover:opacity-90"
                >
                  Explore bounties
                </Link>
              </section>
            ) : (
              <section className="space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="text-lg font-bold text-[var(--foreground)]">
                    Your entries
                  </h2>
                  <span className="text-xs text-[var(--muted)]">
                    {submissions.length} total
                  </span>
                </div>

                {submissions.map((submission) => (
                  <article
                    key={submission.id}
                    className="naro-surface rounded-2xl p-5 transition hover:border-[var(--accent)]/40 sm:p-6"
                  >
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0">
                        <Link
                          href={`/bounties/${submission.bounty_id}`}
                          className="text-xs font-semibold text-[var(--accent)] transition hover:opacity-80"
                        >
                          {submission.bounty_title || "Bounty details"} ↗
                        </Link>
                        <h3 className="mt-2 break-words text-lg font-bold text-[var(--foreground)]">
                          {submission.title}
                        </h3>
                        <p className="mt-2 text-xs text-[var(--muted)]">
                          Submitted{" "}
                          {submission.submitted_at
                            ? new Date(submission.submitted_at).toLocaleString()
                            : "date unavailable"}
                        </p>
                      </div>

                      <span
                        className={`w-fit shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold ${statusStyle(submission.status)}`}
                      >
                        {submission.status}
                      </span>
                    </div>

                    <p className="mt-5 whitespace-pre-wrap break-words text-sm leading-7 text-[var(--muted)]">
                      {submission.description}
                    </p>

                    <div className="mt-5 flex flex-col gap-4 border-t border-[var(--border)] pt-5 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <p className="text-xs text-[var(--muted)]">
                          Potential reward
                        </p>
                        <p className="mt-1 font-semibold text-[var(--foreground)]">
                          {submission.reward || "See bounty details"}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
                        {submission.proof && (
                          <a
                            href={submission.proof}
                            target="_blank"
                            rel="noreferrer"
                            className="text-sm font-semibold text-[var(--accent)] underline-offset-4 transition hover:underline"
                          >
                            View proof ↗
                          </a>
                        )}

                        {submission.submission_tx_hash && (
                          <a
                            href={`https://explore.qore.network/tx/${submission.submission_tx_hash}`}
                            target="_blank"
                            rel="noreferrer"
                            className="text-sm font-semibold text-[var(--accent)] underline-offset-4 transition hover:underline"
                          >
                            View transaction ↗
                          </a>
                        )}
                      </div>
                    </div>
                  </article>
                ))}
              </section>
            )}
          </>
        )}
      </div>
    </main>
  );
}
