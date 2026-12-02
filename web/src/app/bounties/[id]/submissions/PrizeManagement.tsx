"use client";

import { useEffect, useState } from "react";
import {
  createPublicClient, formatUnits, http,
  type Address, type Hash,
} from "viem";
import { useAccount } from "wagmi";
import {
  dianaTestnet, DIANA_ESCROW_ADDRESS,
  bountyEscrowV2AbiConfig,
} from "../../../../lib/diana";
import WalletButton from "../../../../components/WalletButton";
import {
  createNaroAction, executeNaroActions,
  getNaroSmartAccountAddress, NaroOperation,
} from "../../../../lib/naro-smart-account";

const abi = bountyEscrowV2AbiConfig as any;
const publicClient = createPublicClient({
  chain: dianaTestnet,
  transport: http("https://evm-testnet.qore.host"),
});

type Props = {
  bountyId: string;
  creatorAddress: string;
  shortlistedSubmissions: Array<{
    id: string;
    title: string;
    onchainSubmissionId?: string;
  }>;
};

type BountyData = readonly [
  bigint, Address, bigint, bigint, bigint, bigint, bigint,
  bigint, bigint, bigint, bigint, bigint, bigint, number,
  `0x${string}`, boolean, boolean, boolean
];

type Submission = {
  databaseId: string;
  title: string;
  submissionId: bigint;
  contributor: Address;
  status: number;
  assignedPosition: bigint;
};

type Position = {
  position: number;
  amount: bigint;
  assigned: boolean;
  submissionId: bigint;
};

const amountText = (amount: bigint) =>
  formatUnits(amount, 18)
    .replace(/(\.\d*?[1-9])0+$|\.0+$/, "$1");

export default function PrizeManagement({
  bountyId, creatorAddress, shortlistedSubmissions,
}: Props) {
  const { address, isConnected } = useAccount();
  const [smartAccountAddress, setSmartAccountAddress] =
    useState<Address | null>(null);

  useEffect(() => {
    let active = true;
    setSmartAccountAddress(null);

    if (address) {
      getNaroSmartAccountAddress(address)
        .then((account) => {
          if (active) setSmartAccountAddress(account);
        })
        .catch(() => {
          if (active) setSmartAccountAddress(null);
        });
    }

    return () => {
      active = false;
    };
  }, [address]);

  const [bounty, setBounty] = useState<BountyData>();
  const [positions, setPositions] = useState<Position[]>([]);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [nextPosition, setNextPosition] = useState(1n);
  const [selected, setSelected] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [txHash, setTxHash] = useState<Hash>();

  const validId = /^\d+$/.test(bountyId);
  const id = validId ? BigInt(bountyId) : null;
  const isCreator =
    Boolean(smartAccountAddress) &&
    smartAccountAddress!.toLowerCase() === creatorAddress.toLowerCase();

  async function refresh() {
    if (id === null) {
      setError("Invalid on-chain bounty ID.");
      setLoading(false);
      return;
    }

    setLoading(true);
    setError("");

    try {
      const [rawBounty, rawAmounts, rawNext] = await Promise.all([
        publicClient.readContract({
          address: DIANA_ESCROW_ADDRESS, abi,
          functionName: "bounties", args: [id],
        }),
        publicClient.readContract({
          address: DIANA_ESCROW_ADDRESS, abi,
          functionName: "getPayoutAmounts", args: [id],
        }),
        publicClient.readContract({
          address: DIANA_ESCROW_ADDRESS, abi,
          functionName: "nextPayoutPosition", args: [id],
        }),
      ]);

      const currentBounty = rawBounty as unknown as BountyData;
      const amounts = rawAmounts as bigint[];

      const currentPositions = await Promise.all(
        amounts.map(async (amount, index) => {
          const result = (await publicClient.readContract({
            address: DIANA_ESCROW_ADDRESS, abi,
            functionName: "getPositionAssignment",
            args: [id, BigInt(index + 1)],
          })) as readonly [boolean, bigint, bigint];

          return {
            position: index + 1, amount,
            assigned: result[0], submissionId: result[1],
          };
        })
      );

      const currentSubmissions = await Promise.all(
        shortlistedSubmissions
          .filter((item) =>
            item.onchainSubmissionId &&
            /^\d+$/.test(item.onchainSubmissionId)
          )
          .map(async (item) => {
            const submissionId = BigInt(item.onchainSubmissionId!);
            const result = (await publicClient.readContract({
              address: DIANA_ESCROW_ADDRESS, abi,
              functionName: "getSubmission",
              args: [id, submissionId],
            })) as readonly [
              bigint, Address, `0x${string}`, `0x${string}`, number, bigint
            ];

            return {
              databaseId: item.id, title: item.title,
              submissionId, contributor: result[1],
              status: Number(result[4]), assignedPosition: result[5],
            };
          })
      );

      setBounty(currentBounty);
      setPositions(currentPositions);
      setSubmissions(currentSubmissions);
      setNextPosition(rawNext as bigint);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Unable to load Diana prize state."
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    bountyId,
    shortlistedSubmissions
      .map((item) => `${item.id}:${item.onchainSubmissionId ?? ""}`)
      .join("|"),
  ]);

  async function transact(
    operation: NaroOperation,
    values: { value1?: bigint; value2?: bigint },
    success: string
  ) {
    setError("");
    setMessage("");

    if (!isConnected || !address || !smartAccountAddress) {
      setError("Connect your QoreX wallet and wait for your Naro smart account to load.");
      return;
    }
    if (!isCreator) {
      setError("Only the bounty creator can perform this action.");
      return;
    }
    if (id === null) {
      setError("Invalid bounty ID.");
      return;
    }

    setBusy(true);
    try {
      const execution = await executeNaroActions({
        actions: [createNaroAction(operation, { bountyId: id, ...values })],
        summary:
          operation === NaroOperation.FinalizeWinners
            ? "Finalize Naro bounty winners"
            : "Process Naro bounty prize payouts",
        onStatus: setMessage,
      });
      setTxHash(execution.hash);
      setMessage(success);
      await refresh();
    } catch (cause) {
      const detail = cause instanceof Error ? cause.message : "Transaction failed.";
      if (/AllSubmissionsNotResolved/i.test(detail)) {
        setError("Resolve every submission before finalizing winners.");
      } else if (/WinnersAlreadyFinalized/i.test(detail)) {
        setError("Winners have already been finalized.");
      } else if (/NotCreator/i.test(detail)) {
        setError("Only the bounty creator can perform this action.");
      } else if (/reject|denied|user cancel/i.test(detail)) {
        setError("Transaction cancelled in your QoreX wallet.");
      } else {
        setError(detail.slice(0, 260));
      }
    } finally {
      setBusy(false);
    }
  }

  async function smartAccountTransact(
    operation: NaroOperation,
    values: { value1: bigint; value2?: bigint },
    success: string
  ) {
    setError("");
    setMessage("");

    if (!isConnected || !address || !smartAccountAddress) {
      setError("Connect your QoreX wallet and wait for your Naro smart account to load.");
      return;
    }
    if (!isCreator) {
      setError("Only the bounty creator can manage prize assignments.");
      return;
    }
    if (id === null) {
      setError("Invalid bounty ID.");
      return;
    }

    setBusy(true);
    try {
      const execution = await executeNaroActions({
        actions: [createNaroAction(operation, { bountyId: id, ...values })],
        summary:
          operation === NaroOperation.AssignPrizePosition
            ? "Assign Naro bounty prize position"
            : "Remove Naro bounty prize assignment",
        onStatus: setMessage,
      });
      setTxHash(execution.hash);
      setMessage(success);
      await refresh();
    } catch (cause) {
      const detail = cause instanceof Error ? cause.message : "Transaction failed.";
      if (/SubmissionNotShortlisted/i.test(detail)) {
        setError("Only an on-chain shortlisted submission can receive a prize.");
      } else if (/WinnersAlreadyFinalized/i.test(detail)) {
        setError("Winners have already been finalized.");
      } else if (/ReviewPeriodNotEnded/i.test(detail)) {
        setError("The review period has ended. Prize assignments are closed.");
      } else if (/NotCreator/i.test(detail)) {
        setError("Only the bounty creator can perform this action.");
      } else if (/reject|denied|user cancel/i.test(detail)) {
        setError("Transaction cancelled in your QoreX wallet.");
      } else {
        setError(detail.slice(0, 260));
      }
    } finally {
      setBusy(false);
    }
  }

  async function assign(submission: Submission) {
    const value = selected[submission.databaseId];
    if (!value || id === null) {
      setError("Choose a prize position first.");
      return;
    }

    const position = Number(value);
    const occupant = positions.find(
      (item) => item.position === position && item.assigned
    );

    if (occupant && occupant.submissionId !== submission.submissionId) {
      if (!window.confirm(
        `Position ${position} is occupied. The current assignee will be displaced but remain shortlisted. Continue?`
      )) return;
    }

    await smartAccountTransact(
      NaroOperation.AssignPrizePosition,
      {
        value1: submission.submissionId,
        value2: BigInt(position),
      },
      `Prize position ${position} assigned successfully.`
    );
  }

  async function remove(submission: Submission) {
    if (id === null) return;
    if (!window.confirm(`Remove the assignment for ${submission.title}?`)) return;

    await smartAccountTransact(
      NaroOperation.RemovePrizeAssignment,
      { value1: submission.submissionId },
      "Prize assignment removed."
    );
  }

  async function finalize() {
    if (!bounty || id === null) return;
    if (bounty[11] !== bounty[10]) {
      setError("Every submission must be resolved first.");
      return;
    }
    if (bounty[8] === 0n) {
      setError("Assign at least one prize position first.");
      return;
    }
    if (!window.confirm(
      "Finalize these prize assignments? They cannot be changed afterward."
    )) return;

    await transact(
      NaroOperation.FinalizeWinners,
      {},
      "Winners finalized on QoreChain Diana Testnet."
    );
  }

  async function payout() {
    if (!isCreator) {
      setError("Only the bounty creator can trigger payouts.");
      return;
    }
    if (!bounty || id === null || !bounty[16]) {
      setError("Winners must be finalized before payouts can begin.");
      return;
    }
    if (bounty[17]) return;
    if (!window.confirm(
      "Process the next 5 prize positions? Only the bounty creator can trigger payouts."
    )) return;

    await transact(
      NaroOperation.PayoutWinners,
      { value1: 5n },
      "Payout batch confirmed on QoreChain Diana Testnet."
    );
  }

  const reviewOpen =
    Boolean(bounty) &&
    bounty![13] === 0 &&
    BigInt(Math.floor(Date.now() / 1000)) < bounty![5];

  const canManage =
    isConnected && isCreator && reviewOpen && !bounty?.[16];

  const allResolved =
    Boolean(bounty) && bounty![10] === bounty![11];

  return (
    <section className="naro-surface space-y-6 p-5 sm:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#A99BFF]">
            On-chain prize management
          </p>
          <h2 className="mt-2 text-xl font-bold text-[var(--foreground)]">
            Prize positions & payouts
          </h2>
          <p className="mt-2 max-w-xl text-sm leading-6 text-[var(--muted)]">
            Prize amounts and assignments are read directly from the QoreChain Diana escrow.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void refresh()}
          disabled={loading || busy}
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border border-[var(--border)] px-4 py-2.5 text-xs font-semibold text-[var(--foreground)] transition hover:bg-[var(--surface-secondary)] disabled:opacity-50"
        >
          {loading ? "Refreshing..." : "Refresh state"}
        </button>
      </div>

      {loading && (
        <p className="rounded-xl bg-[var(--surface-secondary)] px-4 py-3 text-sm text-[var(--muted)]">
          Loading on-chain prize state...
        </p>
      )}
      {error && (
        <p className="break-words rounded-xl border border-red-500/20 bg-red-500/10 p-4 text-sm text-red-400">
          {error}
        </p>
      )}
      {message && (
        <p className="break-words rounded-xl border border-[#6754D9]/20 bg-[#6754D9]/10 p-4 text-sm text-[#A99BFF]">
          {message}
        </p>
      )}
      {txHash && (
        <a
          href={`https://explore.qore.network/tx/${txHash}`}
          target="_blank"
          rel="noreferrer"
          className="inline-flex text-xs font-semibold text-[#A99BFF] hover:underline"
        >
          View transaction on QoreChain Explorer ↗
        </a>
      )}
      {!isConnected && (
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-secondary)] p-4">
          <p className="mb-3 text-sm text-[var(--muted)]">
            Connect your QoreX wallet to manage prize assignments or trigger payouts.
          </p>
          <WalletButton />
        </div>
      )}

      {bounty && !loading && (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              ["Prize positions", bounty[7].toString()],
              ["Assigned", bounty[8].toString()],
              ["Winners paid", bounty[9].toString()],
              ["Remaining QOR", amountText(bounty[12])],
            ].map(([label, value]) => (
              <div key={label} className="rounded-xl bg-[var(--surface-secondary)] p-4">
                <p className="text-xs font-medium text-[var(--muted)]">{label}</p>
                <p className="mt-2 break-words text-xl font-bold tabular-nums text-[var(--foreground)]">
                  {value}
                </p>
              </div>
            ))}
          </div>

          <div className="space-y-3">
            <div>
              <h3 className="text-base font-bold text-[var(--foreground)]">
                Prize breakdown
              </h3>
              <p className="mt-1 text-xs text-[var(--muted)]">
                Each position has a fixed escrow-backed QOR amount.
              </p>
            </div>

            {positions.length === 0 ? (
              <p className="rounded-xl bg-[var(--surface-secondary)] p-4 text-sm text-[var(--muted)]">
                No prize positions have been configured for this bounty.
              </p>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {positions.map((position) => {
                  const recipient = submissions.find(
                    (item) => item.submissionId === position.submissionId
                  );
                  return (
                    <div key={position.position} className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border)] p-4">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[var(--muted)]">
                          Position {position.position}
                        </p>
                        <p className="mt-1 text-lg font-bold text-[var(--foreground)]">
                          {amountText(position.amount)}{" "}
                          <span className="text-xs font-semibold text-[var(--muted)]">QOR</span>
                        </p>
                        <p className="mt-1 break-words text-xs text-[var(--muted)]">
                          {position.assigned
                            ? `Assigned to ${recipient?.title ?? `submission #${position.submissionId}`}`
                            : "Awaiting assignment"}
                        </p>
                      </div>
                      <span className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold ${
                        position.assigned
                          ? "bg-[#6754D9]/10 text-[#A99BFF]"
                          : "bg-[var(--surface-secondary)] text-[var(--muted)]"
                      }`}>
                        {position.assigned
                          ? bounty[16] ? "Finalized" : "Assigned"
                          : "Open"}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          <div className="space-y-3">
            <div>
              <h3 className="text-base font-bold text-[var(--foreground)]">
                Shortlisted submissions
              </h3>
              <p className="mt-1 text-xs text-[var(--muted)]">
                Assign eligible shortlisted entries to available prize positions.
              </p>
            </div>

            {submissions.length === 0 ? (
              <p className="rounded-xl bg-[var(--surface-secondary)] p-4 text-sm text-[var(--muted)]">
                No shortlisted submissions with valid on-chain IDs are available.
              </p>
            ) : (
              <div className="space-y-3">
                {submissions.map((submission) => {
                  const eligible = submission.status === 1;
                  const currentPosition = Number(submission.assignedPosition);

                  return (
                    <div key={submission.databaseId} className="rounded-xl border border-[var(--border)] p-4">
                      <div className="flex flex-col gap-4">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="break-words text-sm font-bold text-[var(--foreground)]">
                              {submission.title}
                            </p>
                            <span className={`rounded-full px-2 py-1 text-[10px] font-semibold ${
                              eligible
                                ? "bg-[#6754D9]/10 text-[#A99BFF]"
                                : "bg-[var(--surface-secondary)] text-[var(--muted)]"
                            }`}>
                              {eligible
                                ? "Shortlisted"
                                : submission.status === 0
                                  ? "Pending"
                                  : "Rejected"}
                            </span>
                          </div>
                          <p className="mt-2 break-all text-xs text-[var(--muted)]">
                            {submission.contributor}
                          </p>
                          {currentPosition > 0 && (
                            <p className="mt-2 text-xs font-semibold text-[#A99BFF]">
                              Currently assigned to position #{currentPosition}
                            </p>
                          )}
                        </div>

                        {canManage && eligible && (
                          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                            <select
                              value={selected[submission.databaseId] ?? ""}
                              onChange={(event) =>
                                setSelected((current) => ({
                                  ...current,
                                  [submission.databaseId]: event.target.value,
                                }))
                              }
                              className="min-w-0 flex-1 rounded-xl border border-[var(--border)] bg-[var(--surface-secondary)] px-3 py-3 text-sm text-[var(--foreground)] outline-none focus:border-[#6754D9]"
                            >
                              <option value="">Choose prize position</option>
                              {positions.map((position) => (
                                <option key={position.position} value={position.position}>
                                  #{position.position} · {amountText(position.amount)} QOR
                                </option>
                              ))}
                            </select>

                            <div className="flex gap-2">
                              <button
                                type="button"
                                disabled={
                                  busy ||
                                  !selected[submission.databaseId] ||
                                  Number(selected[submission.databaseId]) === currentPosition
                                }
                                onClick={() => void assign(submission)}
                                className="flex-1 rounded-xl bg-[#6754D9] px-4 py-3 text-xs font-bold text-white transition hover:bg-[#5844C7] disabled:cursor-not-allowed disabled:opacity-40 sm:flex-none"
                              >
                                Assign
                              </button>

                              {currentPosition > 0 && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void remove(submission)}
                                  className="flex-1 rounded-xl border border-red-500/30 px-4 py-3 text-xs font-bold text-red-400 transition hover:bg-red-500/10 disabled:opacity-40 sm:flex-none"
                                >
                                  Remove
                                </button>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="space-y-4 border-t border-[var(--border)] pt-5">
            {!bounty[16] ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-bold text-[var(--foreground)]">
                    Finalize winners
                  </h3>
                  <span className={`rounded-full px-3 py-1 text-xs font-semibold ${
                    allResolved
                      ? "bg-[#6754D9]/10 text-[#A99BFF]"
                      : "bg-amber-500/10 text-amber-500"
                  }`}>
                    {allResolved ? "All resolved" : "Review incomplete"}
                  </span>
                </div>

                <p className="text-sm leading-6 text-[var(--muted)]">
                  {allResolved
                    ? "All submissions are resolved."
                    : `${bounty[11]} of ${bounty[10]} submissions resolved. Resolve all submissions before finalizing.`}
                </p>

                {isCreator && (
                  <button
                    type="button"
                    disabled={
                      busy || loading || !reviewOpen ||
                      !allResolved || bounty[8] === 0n
                    }
                    onClick={() => void finalize()}
                    className="w-full rounded-xl bg-[#6754D9] px-5 py-3.5 text-sm font-bold text-white transition hover:bg-[#5844C7] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {busy ? "Processing..." : "Finalize winners"}
                  </button>
                )}

                {!reviewOpen && (
                  <p className="rounded-xl bg-amber-500/10 p-3 text-xs leading-5 text-amber-500">
                    The review period is closed. Prize assignments and finalization are no longer available.
                  </p>
                )}
              </div>
            ) : (
              <div className="space-y-4">
                <div className="rounded-xl border border-[#6754D9]/20 bg-[#6754D9]/10 p-4">
                  <p className="font-bold text-[#A99BFF]">
                    Winners finalized on-chain
                  </p>
                  <p className="mt-1 text-sm text-[var(--muted)]">
                    Next payout position: {nextPosition} of {bounty[7]}.
                  </p>
                </div>

                {bounty[17] ? (
                  <p className="rounded-xl bg-[#6754D9]/10 p-4 text-sm font-semibold text-[#A99BFF]">
                    All prize positions have been processed. Payouts are complete.
                  </p>
                ) : isCreator ? (
                  <button
                    type="button"
                    disabled={busy || loading}
                    onClick={() => void payout()}
                    className="w-full rounded-xl bg-[#6754D9] px-5 py-3.5 text-sm font-bold text-white transition hover:bg-[#5844C7] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {busy ? "Processing..." : "Process next 5 payout positions"}
                  </button>
                ) : (
                  <p className="text-sm text-[var(--muted)]">
                    Only the bounty creator can process payouts.
                  </p>
                )}
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}
