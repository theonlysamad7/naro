"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useAccount } from "wagmi";
import {
  createPublicClient,
  formatUnits,
  http,
  parseAbiItem,
  parseUnits,
  type Address,
} from "viem";
import WalletButton from "../../components/WalletButton";
import {
  dianaTestnet,
  DIANA_ESCROW_ADDRESS,
  bountyEscrowV2AbiConfig,
} from "../../lib/diana";

type BountyItem = {
  id: string;
  title: string;
  description: string;
  creator: Address;
  reward: bigint;
  remainingReward: bigint;
  deadline: bigint;
  status: number;
  submissions: number;
};

type SubmissionItem = {
  id: string;
  bountyId: string;
  bountyTitle: string;
  proof: string;
  resolved: boolean;
  status: "Pending Review" | "Approved" | "Rejected" | "Resolved";
  reward: bigint;
};

const client = createPublicClient({
  chain: dianaTestnet,
  transport: http("https://evm-testnet.qore.host"),
});

const bountyAddress = DIANA_ESCROW_ADDRESS as Address;

const winnerPaidEvent = parseAbiItem(
  "event WinnerPaid(uint256 indexed bountyId, uint256 indexed position, uint256 indexed submissionId, address contributor, uint256 amount)"
);

function shortAddress(address: string) {
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

function formatQor(amount: bigint) {
  return Number(formatUnits(amount, 18)).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function statusStyle(status: SubmissionItem["status"]) {
  if (status === "Approved") {
    return "border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-400/20 dark:bg-indigo-400/10 dark:text-indigo-200";
  }
  if (status === "Rejected") {
    return "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-400/20 dark:bg-rose-400/10 dark:text-rose-200";
  }
  if (status === "Pending Review") {
    return "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-400/20 dark:bg-amber-400/10 dark:text-amber-200";
  }
  return "border-slate-200 bg-slate-100 text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300";
}

export default function ProfilePage() {
  const { address, isConnected } = useAccount();

  const [bounties, setBounties] = useState<BountyItem[]>([]);
  const [submissions, setSubmissions] = useState<SubmissionItem[]>([]);
  const [totalRewards, setTotalRewards] = useState(BigInt(0));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);

  const loadProfile = useCallback(async () => {
    if (!address || !isConnected) {
      setBounties([]);
      setSubmissions([]);
      setTotalRewards(BigInt(0));
      setError("");
      setLoading(false);
      return;
    }

    setLoading(true);
    setError("");

    try {
      const response = await fetch(
        `/api/profile?wallet=${encodeURIComponent(address)}`,
        { cache: "no-store" }
      );

      if (!response.ok) {
        throw new Error("Profile request failed.");
      }

      const data = await response.json();

      function parseReward(value: unknown): bigint {
        const match = String(value ?? "").match(/[0-9]+(?:[.][0-9]+)?/);
        if (!match) return BigInt(0);

        try {
          return parseUnits(match[0], 18);
        } catch {
          return BigInt(0);
        }
      }

      function mapStatus(value: unknown): number {
        const valueText = String(value ?? "Open").toLowerCase();
        if (
          valueText.includes("complete") ||
          valueText.includes("resolved")
        ) return 1;
        if (valueText.includes("cancel")) return 2;
        return 0;
      }

      const mappedBounties: BountyItem[] = (data.bounties ?? []).map(
        (item: Record<string, unknown>) => ({
          id: String(item.id ?? ""),
          title: String(item.title ?? "Untitled bounty"),
          description: String(item.description ?? ""),
          creator: String(item.creator ?? address) as Address,
          reward: parseReward(item.reward),
          remainingReward: BigInt(0),
          deadline: BigInt(0),
          status: mapStatus(item.status ?? item.tag),
          submissions: Number(
            data.bountySubmissionCounts?.[String(item.id)] ?? 0
          ),
        })
      );

      const mappedSubmissions: SubmissionItem[] = (
        data.submissions ?? []
      ).map((item: Record<string, unknown>) => {
        const rawStatus = String(
          item.status ?? "Pending Review"
        ).toLowerCase();

        let status: SubmissionItem["status"] = "Pending Review";

        if (rawStatus.includes("reject")) status = "Rejected";
        else if (rawStatus.includes("resolv")) status = "Resolved";
        else if (rawStatus.includes("approv")) status = "Approved";

        return {
          id: String(item.onchain_submission_id ?? item.id ?? ""),
          bountyId: String(item.bounty_id ?? ""),
          bountyTitle: String(
            item.bounty_title ?? item.title ?? "Untitled bounty"
          ),
          proof: String(item.proof ?? ""),
          resolved: status !== "Pending Review",
          status,
          reward: BigInt(0),
        };
      });

      setBounties(mappedBounties);
      setSubmissions(mappedSubmissions);

      // Earnings are counted only from confirmed WinnerPaid events
      // emitted by the deployed Naro V2 escrow on Diana Testnet.
      try {
        const account = address.toLowerCase();
        const latestBlock = await client.getBlockNumber();
        const chunkSize = BigInt(1000);
        let fromBlock = BigInt(11102804);
        let earnings = BigInt(0);

        while (fromBlock <= latestBlock) {
          const candidate = fromBlock + chunkSize - BigInt(1);
          const toBlock =
            candidate > latestBlock ? latestBlock : candidate;

          const logs = await client.getLogs({
            address: bountyAddress,
            event: winnerPaidEvent,
            fromBlock,
            toBlock,
          });

          for (const log of logs) {
            if (log.args.contributor?.toLowerCase() === account) {
              earnings += log.args.amount ?? BigInt(0);
            }
          }

          fromBlock = toBlock + BigInt(1);
        }

        setTotalRewards(earnings);
      } catch (payoutError) {
        console.error("Payout verification failed:", payoutError);
        setTotalRewards(BigInt(0));
        setError(
          "Profile loaded, but payout totals could not be verified. Refresh to retry."
        );
      }
    } catch (err) {
      console.error("Failed to load profile:", err);
      setBounties([]);
      setSubmissions([]);
      setTotalRewards(BigInt(0));
      setError(
        "We could not load your profile. Please refresh and try again."
      );
    } finally {
      setLoading(false);
    }
  }, [address, isConnected]);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile, refreshKey]);

  const pendingCount = submissions.filter(
    (submission) => submission.status === "Pending Review"
  ).length;

  const statusLabels = ["Active", "Completed", "Cancelled"];
  const cardClass =
    "rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-[#1C1D2B] sm:p-6";
  const mutedClass = "text-slate-500 dark:text-slate-400";
  const headingClass = "font-semibold tracking-tight text-slate-900 dark:text-white";
  const linkClass =
    "font-semibold text-[#6754D9] transition hover:text-[#5140bd] dark:text-[#A99BFF]";

  return (
    <main className="naro-main min-h-screen">
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-7 sm:px-6 sm:py-10 lg:px-8">
        <section className="relative overflow-hidden rounded-3xl border border-[#6754D9]/15 bg-gradient-to-br from-white via-[#F5F4FA] to-[#EAE6FF] p-6 shadow-sm dark:border-[#A99BFF]/15 dark:from-[#1C1D2B] dark:via-[#191A29] dark:to-[#292443] sm:p-8">
          <div className="pointer-events-none absolute -right-16 -top-24 h-64 w-64 rounded-full bg-[#A99BFF]/20 blur-3xl" />
          <div className="relative flex flex-col justify-between gap-6 sm:flex-row sm:items-center">
            <div className="flex items-center gap-4">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[#6754D9] text-lg font-bold text-white shadow-lg shadow-[#6754D9]/20">
                N
              </div>
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#6754D9] dark:text-[#A99BFF]">
                  Naro workspace
                </p>
                <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-950 dark:text-white sm:text-3xl">
                  My Profile
                </h1>
                <p className={`mt-1 text-sm ${mutedClass}`}>
                  Your bounty activity and earnings on QoreChain
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setRefreshKey((value) => value + 1)}
              disabled={loading || !isConnected}
              className="rounded-xl border border-[#6754D9]/20 bg-white/80 px-4 py-2.5 text-sm font-semibold text-[#6754D9] transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/10 dark:bg-white/5 dark:text-[#C2B8FF] dark:hover:bg-white/10"
            >
              {loading ? "Refreshing…" : "↻ Refresh profile"}
            </button>
          </div>
          <div className="relative mt-6 flex flex-wrap gap-2">
            <span className="rounded-full border border-[#6754D9]/15 bg-white/70 px-3 py-1.5 text-xs font-semibold text-[#5140bd] dark:border-white/10 dark:bg-white/5 dark:text-[#C2B8FF]">
              QoreChain Diana Testnet
            </span>
            <span className="rounded-full border border-[#6754D9]/15 bg-white/70 px-3 py-1.5 text-xs font-semibold text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300">
              QOR rewards
            </span>
            <span className="rounded-full border border-[#6754D9]/15 bg-white/70 px-3 py-1.5 text-xs font-semibold text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300">
              On-chain payout verification
            </span>
          </div>
        </section>

        <section className={cardClass}>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className={`text-xs font-bold uppercase tracking-wider ${mutedClass}`}>
                Wallet connection
              </p>
              <h2 className={`mt-1 text-lg ${headingClass}`}>
                {isConnected ? "Wallet connected" : "Connect your wallet"}
              </h2>
              <p className={`mt-1 break-all text-sm ${mutedClass}`}>
                {isConnected && address
                  ? `${shortAddress(address)} · ${address}`
                  : "Connect your wallet to view your bounties, submissions, and rewards."}
              </p>
            </div>
            <WalletButton />
          </div>
        </section>

        {!isConnected ? (
          <section className={`${cardClass} py-12 text-center`}>
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#6754D9]/10 text-2xl text-[#6754D9] dark:text-[#A99BFF]">
              ◈
            </div>
            <h2 className={`mt-4 text-lg ${headingClass}`}>
              Your activity starts here
            </h2>
            <p className={`mx-auto mt-2 max-w-md text-sm ${mutedClass}`}>
              Connect your wallet to see the bounties you have created, work
              you have submitted, and rewards paid to you.
            </p>
          </section>
        ) : (
          <>
            <section className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
              {[
                { label: "Bounties created", value: bounties.length, icon: "◈" },
                { label: "My submissions", value: submissions.length, icon: "↗" },
                { label: "Pending review", value: pendingCount, icon: "◷" },
              ].map((item) => (
                <div key={item.label} className={cardClass}>
                  <div className="flex items-center justify-between gap-2">
                    <p className={`text-xs font-medium ${mutedClass}`}>
                      {item.label}
                    </p>
                    <span className="text-lg text-[#6754D9] dark:text-[#A99BFF]">
                      {item.icon}
                    </span>
                  </div>
                  <p className="mt-3 text-2xl font-bold tabular-nums text-slate-950 dark:text-white sm:text-3xl">
                    {loading ? "…" : item.value}
                  </p>
                </div>
              ))}
              <div className="relative overflow-hidden rounded-2xl border border-[#6754D9]/20 bg-gradient-to-br from-[#6754D9] to-[#5140bd] p-5 text-white shadow-lg shadow-[#6754D9]/15 sm:p-6">
                <div className="absolute -right-8 -top-8 h-28 w-28 rounded-full bg-white/10 blur-xl" />
                <p className="relative text-xs font-semibold text-white/75">
                  Verified rewards earned
                </p>
                <p className="relative mt-3 text-2xl font-bold tabular-nums sm:text-3xl">
                  {loading ? "…" : formatQor(totalRewards)}
                </p>
                <p className="relative mt-1 text-xs font-semibold text-white/75">
                  QOR · Diana Testnet
                </p>
              </div>
            </section>

            {error && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700 dark:border-rose-400/20 dark:bg-rose-400/10 dark:text-rose-200">
                {error}
              </div>
            )}

            {loading && (
              <p className={`text-sm ${mutedClass}`}>
                Loading your profile and verifying payouts on QoreChain Diana Testnet…
              </p>
            )}

            <section className="grid gap-5 lg:grid-cols-2">
              <div className={cardClass}>
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h2 className={`text-lg ${headingClass}`}>My Bounties</h2>
                    <p className={`mt-1 text-sm ${mutedClass}`}>
                      Bounties created by this wallet.
                    </p>
                  </div>
                  <Link
                    href="/create"
                    className="shrink-0 rounded-xl bg-[#6754D9] px-3.5 py-2.5 text-xs font-semibold text-white transition hover:bg-[#5745c5]"
                  >
                    + Create bounty
                  </Link>
                </div>

                {bounties.length === 0 && !loading ? (
                  <div className="mt-6 rounded-xl border border-dashed border-slate-300 p-7 text-center dark:border-white/15">
                    <p className={`text-sm font-semibold ${headingClass}`}>
                      No bounties created yet
                    </p>
                    <p className={`mt-1 text-xs ${mutedClass}`}>
                      Your published bounties will appear here.
                    </p>
                    <Link href="/create" className={`mt-3 inline-block text-sm ${linkClass}`}>
                      Create your first bounty →
                    </Link>
                  </div>
                ) : (
                  <div className="mt-5 space-y-3">
                    {bounties.slice(0, 4).map((bounty) => (
                      <div
                        key={bounty.id}
                        className="rounded-xl border border-slate-200/80 p-4 transition hover:border-[#6754D9]/30 hover:bg-[#6754D9]/[0.025] dark:border-white/10 dark:hover:bg-white/[0.025]"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className={`truncate text-sm ${headingClass}`}>
                              {bounty.title}
                            </p>
                            <p className={`mt-1 text-xs ${mutedClass}`}>
                              Bounty #{bounty.id} · {bounty.submissions} submissions
                            </p>
                            <span className="mt-2 inline-flex rounded-full bg-[#6754D9]/10 px-2.5 py-1 text-[11px] font-semibold text-[#6754D9] dark:text-[#C2B8FF]">
                              {statusLabels[bounty.status] ?? "Unknown status"}
                            </span>
                          </div>
                          <span className="shrink-0 text-sm font-bold text-slate-900 dark:text-white">
                            {formatQor(bounty.reward)}{" "}
                            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                              QOR
                            </span>
                          </span>
                        </div>
                        <p className={`mt-2 text-xs ${mutedClass}`}>
                          Secured by the Naro escrow contract on Diana Testnet.
                        </p>
                        <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-3 dark:border-white/10">
                          <Link
                            href={`/bounties/${bounty.id}`}
                            className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/5"
                          >
                            View bounty
                          </Link>
                          <Link
                            href={`/bounties/${bounty.id}/submissions`}
                            className="rounded-lg bg-[#6754D9] px-3 py-2 text-xs font-semibold text-white transition hover:bg-[#5745c5]"
                          >
                            Review submissions →
                          </Link>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className={cardClass}>
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h2 className={`text-lg ${headingClass}`}>My Submissions</h2>
                    <p className={`mt-1 text-sm ${mutedClass}`}>
                      Work submitted by this wallet.
                    </p>
                  </div>
                  <Link href="/submissions" className={`shrink-0 text-xs ${linkClass}`}>
                    View all →
                  </Link>
                </div>

                {submissions.length === 0 && !loading ? (
                  <div className="mt-6 rounded-xl border border-dashed border-slate-300 p-7 text-center dark:border-white/15">
                    <p className={`text-sm font-semibold ${headingClass}`}>
                      No submissions found
                    </p>
                    <p className={`mt-1 text-xs ${mutedClass}`}>
                      Your submitted work will appear here.
                    </p>
                    <Link href="/" className={`mt-3 inline-block text-sm ${linkClass}`}>
                      Explore bounties →
                    </Link>
                  </div>
                ) : (
                  <div className="mt-5 space-y-3">
                    {submissions.slice(0, 4).map((submission) => (
                      <div
                        key={`${submission.bountyId}-${submission.id}`}
                        className="rounded-xl border border-slate-200/80 p-4 dark:border-white/10"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className={`text-sm ${headingClass}`}>
                              {submission.bountyTitle}
                            </p>
                            <p className={`mt-1 text-xs ${mutedClass}`}>
                              Bounty #{submission.bountyId} · Submission #{submission.id}
                            </p>
                          </div>
                          <span className={`shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${statusStyle(submission.status)}`}>
                            {submission.status}
                          </span>
                        </div>
                        {submission.proof && (
                          <a
                            href={submission.proof}
                            target="_blank"
                            rel="noreferrer"
                            className={`mt-3 inline-block break-all text-xs ${linkClass}`}
                          >
                            View submitted proof ↗
                          </a>
                        )}
                        <div className="mt-3">
                          <Link
                            href={`/bounties/${submission.bountyId}`}
                            className={`text-xs ${linkClass}`}
                          >
                            View bounty →
                          </Link>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>

            <section className={cardClass}>
              <div>
                <h2 className={`text-lg ${headingClass}`}>Recent Activity</h2>
                <p className={`mt-1 text-sm ${mutedClass}`}>
                  Your latest submission activity from the Naro marketplace.
                </p>
              </div>
              <div className="mt-6 space-y-5">
                {submissions.slice(0, 3).map((submission) => (
                  <div
                    key={`activity-${submission.bountyId}-${submission.id}`}
                    className="flex items-start gap-3"
                  >
                    <div className="mt-1.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#6754D9]/10 text-sm text-[#6754D9] dark:text-[#A99BFF]">
                      ↗
                    </div>
                    <div className="min-w-0">
                      <p className={`text-sm ${headingClass}`}>
                        Submitted work for{" "}
                        <span className="font-bold">{submission.bountyTitle}</span>
                      </p>
                      <p className={`mt-1 text-xs ${mutedClass}`}>
                        Submission #{submission.id} · {submission.status}
                      </p>
                    </div>
                  </div>
                ))}
                {submissions.length === 0 && !loading && (
                  <p className={`text-sm ${mutedClass}`}>
                    Your submission activity will appear here.
                  </p>
                )}
              </div>
            </section>
          </>
        )}

        <footer className="flex flex-col items-center justify-between gap-2 border-t border-slate-200/70 pt-5 text-xs text-slate-500 dark:border-white/10 dark:text-slate-400 sm:flex-row">
          <span>Naro · Built on QoreChain</span>
          <span>Rewards are verified from on-chain WinnerPaid events.</span>
        </footer>
      </div>
    </main>
  );
}
