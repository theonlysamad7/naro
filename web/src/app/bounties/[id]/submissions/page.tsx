import Link from "next/link";
import { notFound } from "next/navigation";
import { getBountyById } from "../../../../data/bounties-server";
import { supabaseAdmin } from "../../../../lib/supabase-admin";
import ReviewSubmissionButtons from "./ReviewSubmissionButtons";
import PrizeManagement from "./PrizeManagement";

type Submission = {
  id: string;
  bountyId: string;
  bountyTitle: string;
  title: string;
  description: string;
  proof: string;
  reward: string;
  status: string;
  submittedAt: string;
  reviewedAt?: string;
  onchainSubmissionId?: string;
  walletAddress?: string;
  submissionTxHash?: string;
};

async function getSubmissions(): Promise<Submission[]> {
  const { data, error } = await supabaseAdmin
    .from("submissions")
    .select("*")
    .order("submitted_at", { ascending: false });

  if (error) {
    console.error("Unable to load submissions:", error.message);
    throw new Error("Unable to load submissions.");
  }

  return (data ?? []).map((row) => ({
    id: String(row.id),
    bountyId: String(row.bounty_id),
    bountyTitle: String(row.bounty_title),
    title: String(row.title),
    description: String(row.description),
    proof: String(row.proof),
    reward: String(row.reward ?? ""),
    status: String(row.status ?? "Pending Review"),
    submittedAt: String(row.submitted_at),
    reviewedAt: row.reviewed_at ? String(row.reviewed_at) : undefined,
    onchainSubmissionId:
      row.onchain_submission_id === null ||
      row.onchain_submission_id === undefined
        ? undefined
        : String(row.onchain_submission_id),
    walletAddress: row.wallet_address
      ? String(row.wallet_address)
      : undefined,
    submissionTxHash: row.submission_tx_hash
      ? String(row.submission_tx_hash)
      : undefined,
  }));
}

export default async function BountySubmissionsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const bounty = await getBountyById(id);

  if (!bounty) notFound();

  const submissions = (await getSubmissions()).filter(
    (submission) => submission.bountyId === String(bounty.id)
  );

  const pending = submissions.filter(
    (submission) => submission.status === "Pending Review"
  ).length;

  const shortlisted = submissions.filter(
    (submission) => submission.status === "Shortlisted"
  ).length;

  const rejected = submissions.filter(
    (submission) => submission.status === "Rejected"
  ).length;

  return (
    <main className="naro-main">
      <div className="mx-auto w-full max-w-5xl space-y-7">
        <Link
          href={`/bounties/${bounty.id}`}
          className="inline-flex items-center gap-2 text-sm font-semibold text-[var(--muted)] transition hover:text-[var(--foreground)]"
        >
          <svg
            viewBox="0 0 24 24"
            className="h-4 w-4"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M19 12H5m6-6-6 6 6 6"
            />
          </svg>
          Back to bounty
        </Link>

        <section className="space-y-5">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#A99BFF]">
              Creator workspace
            </p>
            <h1 className="mt-2 text-2xl font-bold tracking-tight text-[var(--foreground)] sm:text-3xl">
              Submission review
            </h1>
            <p className="mt-2 text-sm leading-6 text-[var(--muted)]">
              Review contributor work and manage rewards secured in the bounty
              escrow.
            </p>
            <h2 className="mt-5 text-lg font-semibold text-[var(--foreground)]">
              {bounty.title}
            </h2>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="naro-surface p-4">
              <p className="text-2xl font-bold tabular-nums text-[var(--foreground)]">
                {submissions.length}
              </p>
              <p className="mt-1 text-xs font-medium text-[var(--muted)]">
                Total submissions
              </p>
            </div>

            <div className="naro-surface p-4">
              <p className="text-2xl font-bold tabular-nums text-amber-500">
                {pending}
              </p>
              <p className="mt-1 text-xs font-medium text-[var(--muted)]">
                Pending review
              </p>
            </div>

            <div className="naro-surface p-4">
              <p className="text-2xl font-bold tabular-nums text-[#A99BFF]">
                {shortlisted}
              </p>
              <p className="mt-1 text-xs font-medium text-[var(--muted)]">
                Shortlisted
              </p>
            </div>

            <div className="naro-surface p-4">
              <p className="text-2xl font-bold tabular-nums text-[var(--muted)]">
                {rejected}
              </p>
              <p className="mt-1 text-xs font-medium text-[var(--muted)]">
                Rejected
              </p>
            </div>
          </div>
        </section>

        <section className="space-y-3">
          <div>
            <h2 className="text-lg font-bold text-[var(--foreground)]">
              Prize management
            </h2>
            <p className="mt-1 text-sm text-[var(--muted)]">
              Manage shortlisted entries, assign prize positions and process
              payouts.
            </p>
          </div>

          <PrizeManagement
            bountyId={String(bounty.id)}
            creatorAddress={bounty.creator}
            shortlistedSubmissions={submissions
              .filter((submission) => submission.status === "Shortlisted")
              .map((submission) => ({
                id: submission.id,
                title: submission.title,
                onchainSubmissionId: submission.onchainSubmissionId,
              }))}
          />
        </section>

        <section className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold text-[var(--foreground)]">
                Submitted work
              </h2>
              <p className="mt-1 text-sm text-[var(--muted)]">
                Review each contribution and its supporting proof.
              </p>
            </div>
            <span className="text-xs font-medium text-[var(--muted)]">
              {submissions.length}{" "}
              {submissions.length === 1 ? "entry" : "entries"}
            </span>
          </div>

          {submissions.length === 0 ? (
            <div className="naro-surface border-dashed p-10 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#6754D9]/10 text-[#A99BFF]">
                <svg
                  viewBox="0 0 24 24"
                  className="h-6 w-6"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M7 3.75h7l4 4v12.5H7a2 2 0 0 1-2-2v-12.5a2 2 0 0 1 2-2Z"
                  />
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M14 3.75v4h4M8.5 12h7M8.5 15.5h7"
                  />
                </svg>
              </div>
              <h3 className="mt-4 font-bold text-[var(--foreground)]">
                No submissions yet
              </h3>
              <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-[var(--muted)]">
                Contributor submissions for this bounty will appear here.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {submissions.map((submission) => (
                <article
                  key={submission.id}
                  className="naro-surface space-y-5 p-5 sm:p-6"
                >
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-full px-3 py-1 text-xs font-semibold ${
                            submission.status === "Shortlisted"
                              ? "bg-[#6754D9]/10 text-[#A99BFF]"
                              : submission.status === "Rejected"
                                ? "bg-red-500/10 text-red-400"
                                : "bg-amber-500/10 text-amber-500"
                          }`}
                        >
                          {submission.status}
                        </span>
                        <span className="text-xs text-[var(--muted)]">
                          {new Date(submission.submittedAt).toLocaleString()}
                        </span>
                      </div>

                      <h3 className="mt-3 break-words text-lg font-bold text-[var(--foreground)]">
                        {submission.title}
                      </h3>

                      {submission.walletAddress && (
                        <p className="mt-2 break-all text-xs text-[var(--muted)]">
                          Contributor: {submission.walletAddress}
                        </p>
                      )}
                    </div>

                    <div className="shrink-0 rounded-xl bg-[var(--surface-secondary)] px-4 py-3 sm:text-right">
                      <p className="text-xs text-[var(--muted)]">Reward</p>
                      <p className="mt-1 font-bold text-[var(--foreground)]">
                        {submission.reward || "See payout tiers"}
                      </p>
                    </div>
                  </div>

                  <div className="rounded-xl bg-[var(--surface-secondary)] p-4">
                    <p className="mb-2 text-xs font-bold uppercase tracking-wider text-[var(--muted)]">
                      Description
                    </p>
                    <p className="whitespace-pre-wrap break-words text-sm leading-6 text-[var(--foreground)]">
                      {submission.description}
                    </p>
                  </div>

                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-[var(--muted)]">
                      Proof of work
                    </p>
                    <a
                      href={submission.proof}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-2 block break-all text-sm font-semibold text-[#A99BFF] hover:underline"
                    >
                      {submission.proof}
                    </a>
                  </div>

                  {submission.submissionTxHash && (
                    <a
                      href={`https://explore.qore.network/tx/${submission.submissionTxHash}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex text-xs font-semibold text-[#A99BFF] hover:underline"
                    >
                      View submission transaction on QoreChain Explorer
                    </a>
                  )}

                  {submission.status === "Pending Review" && (
                    <div className="border-t border-[var(--border)] pt-5">
                      <ReviewSubmissionButtons
                        bountyId={submission.bountyId}
                        submissionId={submission.id}
                        onchainSubmissionId={
                          submission.onchainSubmissionId ?? ""
                        }
                        creatorAddress={bounty.creator}
                      />
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
