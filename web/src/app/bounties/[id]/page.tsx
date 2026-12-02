import Link from "next/link";
import DeadlineCountdown from "../../../components/DeadlineCountdown";
import { notFound } from "next/navigation";
import { getBountyById } from "../../../data/bounties-server";
import BountyActions from "../../../components/BountyActions";

export const dynamic = "force-dynamic";

export default async function BountyDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  if (!/^\d+$/.test(id)) notFound();

  const bounty = await getBountyById(id);
  if (!bounty) notFound();

  const creatorAddress = /^0x[a-fA-F0-9]{40}$/.test(bounty.creator)
    ? bounty.creator
    : "";

  const deadlineValue = bounty.deadline || bounty.time;
  const deadlineDate = new Date(deadlineValue);
  const deadlinePassed =
    !Number.isNaN(deadlineDate.getTime()) &&
    deadlineDate.getTime() <= Date.now();

  const deadlineIso = Number.isNaN(deadlineDate.getTime())
    ? ""
    : deadlineDate.toISOString();

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6">
      <Link
        href="/#bounties"
        className="inline-flex items-center gap-2 text-sm font-semibold text-[var(--muted)] transition hover:text-[var(--primary)]"
      >
        <span aria-hidden="true">←</span>
        Back to opportunities
      </Link>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-6">
          <section className="naro-surface overflow-hidden p-5 sm:p-8">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-[var(--surface-soft)] px-3 py-1.5 text-xs font-bold text-[var(--primary)]">
                {bounty.category}
              </span>
              <span className="rounded-full border border-[var(--border)] px-3 py-1.5 text-xs font-semibold text-[var(--muted)]">
                QoreChain bounty
              </span>
              <span
                className={`rounded-full px-3 py-1.5 text-xs font-bold ${
                  deadlinePassed
                    ? "bg-amber-500/10 text-amber-600"
                    : "bg-[var(--primary)]/10 text-[var(--primary)]"
                }`}
              >
                {deadlinePassed ? "Deadline passed" : bounty.status ?? "Open"}
              </span>
            </div>

            <h1 className="mt-6 break-words text-3xl font-bold leading-tight tracking-tight text-[var(--foreground)] sm:text-4xl">
              {bounty.title}
            </h1>

            <p className="mt-5 whitespace-pre-wrap break-words text-sm leading-7 text-[var(--muted)] sm:text-base">
              {bounty.description}
            </p>

            {bounty.requirements && (
              <div className="mt-7 rounded-2xl border border-[var(--border)] bg-[var(--surface-soft)] p-5">
                <h2 className="text-base font-bold text-[var(--foreground)]">
                  Requirements
                </h2>
                <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-7 text-[var(--muted)]">
                  {bounty.requirements}
                </p>
              </div>
            )}

            <div className="mt-8 border-t border-[var(--border)] pt-7">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.16em] text-[var(--primary)]">
                  Take part
                </p>
                <h2 className="mt-2 text-xl font-bold text-[var(--foreground)]">
                  Contribute to this bounty
                </h2>
                <p className="mt-2 text-sm leading-6 text-[var(--muted)]">
                  Connect through QoreX and use your Naro smart account to
                  participate securely.
                </p>
              </div>

              {creatorAddress && deadlineIso ? (
                <BountyActions
                  bountyId={bounty.id}
                  creatorAddress={creatorAddress}
                  deadline={deadlineIso}
                />
              ) : (
                <p className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm leading-6 text-amber-600">
                  Creator wallet or deadline information is missing from the
                  saved record. On-chain actions are unavailable until the
                  record is corrected.
                </p>
              )}
            </div>
          </section>

          <section className="naro-surface p-5 sm:p-7">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[var(--primary)]">
              Published by
            </p>
            <h2 className="mt-2 text-lg font-bold text-[var(--foreground)]">
              Bounty creator
            </h2>

            <div className="mt-5 flex min-w-0 items-center gap-3">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[var(--primary)] text-sm font-bold text-white">
                {creatorAddress
                  ? creatorAddress.slice(2, 4).toUpperCase()
                  : "NA"}
              </div>
              <div className="min-w-0">
                <p className="break-all text-sm font-semibold text-[var(--foreground)]">
                  {creatorAddress || bounty.creator}
                </p>
                <p className="mt-1 text-xs text-[var(--muted)]">
                  {creatorAddress
                    ? "Creator wallet on QoreChain"
                    : "Creator wallet unavailable"}
                </p>
              </div>
            </div>
          </section>
        </div>

        <aside className="naro-surface p-5 sm:p-6 lg:sticky lg:top-6">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-[var(--muted)]">
            Total bounty reward
          </p>

          <div className="mt-3 flex items-start justify-between gap-3">
            <p className="break-words text-3xl font-bold tracking-tight text-[var(--foreground)]">
              {bounty.reward}
            </p>
            <span className="shrink-0 rounded-xl bg-[var(--primary)]/10 px-3 py-2 text-xs font-bold text-[var(--primary)]">
              QOR
            </span>
          </div>

          <div className="my-6 border-t border-[var(--border)]" />

          <div className="space-y-5">
            <div>
              <p className="text-xs text-[var(--muted)]">Deadline</p>
              <p className="mt-1 text-sm font-semibold text-[var(--foreground)]">
                {deadlineIso ? (
                  <DeadlineCountdown
                    deadline={deadlineIso}
                    fallback={bounty.time}
                  />
                ) : (
                  "Not available"
                )}
              </p>
            </div>

            <div>
              <p className="text-xs text-[var(--muted)]">Submissions</p>
              <p className="mt-1 text-sm font-semibold text-[var(--foreground)]">
                {bounty.submissions}
              </p>
            </div>

            <div>
              <p className="text-xs text-[var(--muted)]">Winner positions</p>
              <p className="mt-1 text-sm font-semibold text-[var(--foreground)]">
                {bounty.winners}
              </p>
            </div>

            <div>
              <p className="text-xs text-[var(--muted)]">Network</p>
              <p className="mt-1 text-sm font-semibold text-[var(--foreground)]">
                QoreChain Diana Testnet
              </p>
            </div>

            <div>
              <p className="text-xs text-[var(--muted)]">Reward asset</p>
              <p className="mt-1 text-sm font-semibold text-[var(--foreground)]">
                QOR
              </p>
            </div>
          </div>

          <Link
            href={`/bounties/${bounty.id}/submissions`}
            className="mt-7 flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--primary)] px-4 py-3.5 text-sm font-bold text-white transition hover:bg-[var(--primary-hover)]"
          >
            View submissions
            <span aria-hidden="true">→</span>
          </Link>

          {creatorAddress && (
            <a
              href={`https://explore.qore.network/address/${creatorAddress}`}
              target="_blank"
              rel="noreferrer"
              className="mt-3 flex w-full items-center justify-center rounded-xl border border-[var(--border)] px-4 py-3 text-sm font-semibold text-[var(--foreground)] transition hover:bg-[var(--surface-soft)]"
            >
              View creator on Qore Explorer ↗
            </a>
          )}
        </aside>
      </div>
    </div>
  );
}
