"use client";

import Link from "next/link";
import { useState } from "react";
import {
  formatUnits,
  type Address,
  type Hash,
} from "viem";
import { useAccount, useReadContract } from "wagmi";
import {
  DIANA_ESCROW_ADDRESS,
  bountyEscrowV2AbiConfig,
} from "../lib/diana";
import {
  createNaroAction,
  executeNaroActions,
  NaroOperation,
} from "../lib/naro-smart-account";
import WalletButton from "./WalletButton";

type Props = {
  bountyId: string;
  creatorAddress: string;
  deadline: string;
};

type BountyData = readonly [
  bigint,
  Address,
  bigint,
  bigint,
  bigint,
  bigint,
  bigint,
  bigint,
  bigint,
  bigint,
  bigint,
  bigint,
  number,
  `0x${string}`,
  boolean,
  boolean,
];

export default function BountyActions({
  bountyId,
  creatorAddress,
  deadline,
}: Props) {
  const { address, isConnected } = useAccount();

  const [error, setError] = useState("");
  const [txHash, setTxHash] = useState<Hash>();
  const [isExecuting, setIsExecuting] = useState(false);
  const [refundConfirmed, setRefundConfirmed] = useState(false);
  const [executionStatus, setExecutionStatus] = useState("");

  const bountyNumber = /^\d+$/.test(bountyId)
    ? BigInt(bountyId)
    : null;

  const expired = Date.now() >= new Date(deadline).getTime();

  const isCreator =
    Boolean(address) &&
    address!.toLowerCase() === creatorAddress.toLowerCase();

  const {
    data: bountyRaw,
    isLoading: bountyLoading,
    isError: bountyError,
    refetch: refetchBounty,
  } = useReadContract({
    address: DIANA_ESCROW_ADDRESS,
    abi: bountyEscrowV2AbiConfig,
    functionName: "bounties",
    args: bountyNumber === null ? undefined : [bountyNumber],
    query: {
      enabled: bountyNumber !== null && isConnected && isCreator,
      refetchOnWindowFocus: true,
    },
  });

  const bounty = bountyRaw as unknown as BountyData | undefined;

  const reviewEndsAt = bounty?.[5];
  const submissionCount = bounty?.[9];
  const resolvedSubmissions = bounty?.[10];
  const remainingReward = bounty?.[11];
  const winnersFinalized = bounty?.[14];
  const payoutsComplete = bounty?.[15];

  const reviewEnded =
    reviewEndsAt !== undefined &&
    BigInt(Math.floor(Date.now() / 1000)) >= reviewEndsAt;

  const allSubmissionsResolved =
    submissionCount !== undefined &&
    resolvedSubmissions !== undefined &&
    resolvedSubmissions === submissionCount;

  const noSubmissions = submissionCount === 0n;

  const normalRefundEligible =
    allSubmissionsResolved &&
    winnersFinalized === true &&
    payoutsComplete === true;

  const refundEligible =
    reviewEnded &&
    (noSubmissions || normalRefundEligible) &&
    remainingReward !== undefined &&
    remainingReward > 0n;

  async function claimRefund() {
    setError("");
    setExecutionStatus("");

    if (!isConnected || !address) {
      setError("Connect the bounty creator's QoreX wallet first.");
      return;
    }

    if (!isCreator) {
      setError("Only the bounty creator can claim this refund.");
      return;
    }

    if (bountyNumber === null) {
      setError("Invalid bounty ID.");
      return;
    }

    const result = await refetchBounty();
    const current = result.data as unknown as BountyData | undefined;

    if (!current) {
      setError(
        "Unable to verify refund conditions on Diana Testnet. Please try again."
      );
      return;
    }

    const currentReviewEnded =
      BigInt(Math.floor(Date.now() / 1000)) >= current[5];

    const currentNoSubmissions = current[10] === 0n;

    const currentNormalEligible =
      current[10] === current[9] &&
      current[14] &&
      current[15];

    if (!currentReviewEnded) {
      setError("The review period has not ended yet.");
      return;
    }

    if (!currentNoSubmissions && !currentNormalEligible) {
      if (current[10] < current[9]) {
        setError(
          "All submissions must be resolved before a normal refund can be claimed."
        );
      } else if (!current[14]) {
        setError(
          "Winners must be finalised before a normal refund can be claimed."
        );
      } else if (!current[15]) {
        setError(
          "Winner payouts must be completed before a normal refund can be claimed."
        );
      } else {
        setError("The contract does not currently permit this refund.");
      }
      return;
    }

    if (current[11] === 0n) {
      setError("There is no remaining QOR to refund.");
      return;
    }

    setIsExecuting(true);

    try {
      const execution = await executeNaroActions({
        actions: [
          createNaroAction(NaroOperation.ClaimRefund, {
            bountyId: bountyNumber,
          }),
        ],
        summary: "Claim Naro bounty refund",
        onStatus: setExecutionStatus,
      });

      setTxHash(execution.hash);
      setRefundConfirmed(true);
      setExecutionStatus("Refund confirmed on QoreChain Diana Testnet.");

      await refetchBounty();
    } catch (cause) {
      const message =
        cause instanceof Error
          ? cause.message
          : "The refund transaction failed.";

      if (/ReviewPeriodNotEnded/i.test(message)) {
        setError("The review period has not ended yet.");
      } else if (/AllSubmissionsNotResolved/i.test(message)) {
        setError(
          "Resolve every submission before claiming a normal refund."
        );
      } else if (/PayoutsNotComplete/i.test(message)) {
        setError(
          "Complete winner payouts before claiming a normal refund."
        );
      } else if (/NotCreator/i.test(message)) {
        setError("Only the bounty creator can claim this refund.");
      } else if (/reject|denied|user cancel/i.test(message)) {
        setError("The transaction was cancelled in your QoreX wallet.");
      } else {
        setError(message.slice(0, 240));
      }
    } finally {
      setIsExecuting(false);
    }
  }

  if (refundConfirmed) {
    return (
      <div className="naro-surface mt-5 rounded-2xl border border-indigo-300/40 p-5">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-lg text-[var(--accent)]">
            ✓
          </div>
          <div>
            <p className="font-semibold text-[var(--foreground)]">
              Refund confirmed
            </p>
            <p className="mt-1 text-sm leading-6 text-[var(--muted)]">
              Your remaining bounty escrow has been returned on QoreChain Diana Testnet.
            </p>
          </div>
        </div>

        {txHash && (
          <a
            href={`https://explore.qore.network/tx/${txHash}`}
            target="_blank"
            rel="noreferrer"
            className="mt-4 inline-flex text-sm font-semibold text-[var(--accent)] underline-offset-4 hover:underline"
          >
            View refund transaction ↗
          </a>
        )}
      </div>
    );
  }

  return (
    <div className="mt-5 space-y-4">
      {!expired ? (
        <div className="rounded-2xl border border-[var(--accent)]/20 bg-[var(--accent-soft)]/40 p-5">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--accent)]">
            <span className="h-2 w-2 rounded-full bg-[var(--accent)]" />
            Open for contributions
          </div>

          <h3 className="mt-3 text-lg font-bold text-[var(--foreground)]">
            Ready to contribute?
          </h3>

          <p className="mt-2 text-sm leading-6 text-[var(--muted)]">
            Submit your work before the deadline. Transactions are authorized through your QoreX-enabled Naro Smart Account.
          </p>

          {!isConnected ? (
            <div className="mt-5">
              <WalletButton />
            </div>
          ) : isCreator ? (
            <p className="mt-5 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 text-sm leading-6 text-[var(--muted)]">
              You created this bounty. A different wallet must submit the work.
            </p>
          ) : (
            <Link
              href={`/bounties/${bountyId}/submit`}
              className="mt-5 flex w-full items-center justify-center rounded-xl bg-[var(--accent)] px-5 py-3 font-semibold text-white shadow-sm transition hover:opacity-90"
            >
              Submit work <span className="ml-2">↗</span>
            </Link>
          )}
        </div>
      ) : (
        <div className="rounded-2xl border border-amber-300/40 bg-amber-50 p-5 dark:border-amber-400/20 dark:bg-amber-400/5">
          <p className="font-semibold text-amber-900 dark:text-amber-200">
            Submission deadline passed
          </p>
          <p className="mt-1 text-sm leading-6 text-amber-800 dark:text-amber-200/80">
            New submissions are closed for this bounty. Existing entries can still go through review and payout.
          </p>
        </div>
      )}

      {expired && isConnected && isCreator && (
        <div className="naro-surface rounded-2xl p-5">
          <div className="flex items-center justify-between gap-3">
            <h3 className="font-bold text-[var(--foreground)]">
              Remaining escrow
            </h3>
            <span className="rounded-full border border-[var(--border)] px-2.5 py-1 text-xs font-medium text-[var(--muted)]">
              Creator controls
            </span>
          </div>

          {bountyLoading ? (
            <p className="mt-4 text-sm text-[var(--muted)]">
              Checking refund eligibility on Diana Testnet…
            </p>
          ) : bountyError || !bounty ? (
            <p className="mt-4 text-sm leading-6 text-rose-600 dark:text-rose-300">
              Unable to read the refund conditions. Refresh the page and try again.
            </p>
          ) : !reviewEnded ? (
            <p className="mt-4 rounded-xl bg-amber-50 p-3 text-sm leading-6 text-amber-800 dark:bg-amber-400/5 dark:text-amber-200">
              The review period is still active. Refunds become available after it ends.
            </p>
          ) : remainingReward === 0n ? (
            <p className="mt-4 text-sm text-[var(--muted)]">
              There is no remaining QOR to refund.
            </p>
          ) : submissionCount !== undefined &&
            !noSubmissions &&
            !normalRefundEligible ? (
            <p className="mt-4 rounded-xl bg-amber-50 p-3 text-sm leading-6 text-amber-800 dark:bg-amber-400/5 dark:text-amber-200">
              {resolvedSubmissions?.toString() ?? "Some"} of{" "}
              {submissionCount.toString()} submissions resolved.
              {!allSubmissionsResolved
                ? " Resolve all submissions before a normal refund."
                : !winnersFinalized
                  ? " Finalise the winner positions."
                  : !payoutsComplete
                    ? " Complete winner payouts."
                    : " A winner must receive a payout."}
            </p>
          ) : refundEligible ? (
            <>
              <div className="mt-4 rounded-xl bg-[var(--surface-hover)] p-4">
                <p className="text-xs text-[var(--muted)]">
                  Available for refund
                </p>
                <p className="mt-1 text-2xl font-bold tabular-nums text-[var(--foreground)]">
                  {formatUnits(remainingReward!, 18)}{" "}
                  <span className="text-sm font-semibold text-[var(--muted)]">
                    QOR
                  </span>
                </p>
              </div>

              <p className="mt-3 text-xs leading-5 text-[var(--muted)]">
                Refund eligibility is checked again on-chain before the transaction is submitted.
              </p>

              <button
                type="button"
                onClick={claimRefund}
                disabled={isExecuting}
                className="mt-4 flex w-full items-center justify-center rounded-xl bg-[var(--accent)] px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isExecuting
                  ? "Authorizing with QoreX..."
                  : "Claim remaining refund"}
              </button>
            </>
          ) : (
            <p className="mt-4 text-sm leading-6 text-[var(--muted)]">
              Refund eligibility could not be confirmed. Refresh the page and try again.
            </p>
          )}

          {executionStatus && isExecuting && (
            <p className="mt-3 text-xs leading-5 text-[var(--muted)]">
              {executionStatus}
            </p>
          )}

          {error && (
            <p className="mt-3 break-words rounded-xl border border-rose-300/40 bg-rose-50 p-3 text-sm leading-5 text-rose-700 dark:border-rose-400/20 dark:bg-rose-400/5 dark:text-rose-300">
              {error}
            </p>
          )}

          {txHash && !refundConfirmed && (
            <a
              href={`https://explore.qore.network/tx/${txHash}`}
              target="_blank"
              rel="noreferrer"
              className="mt-3 inline-flex text-sm font-semibold text-[var(--accent)] underline-offset-4 hover:underline"
            >
              View pending transaction ↗
            </a>
          )}
        </div>
      )}
    </div>
  );
}
