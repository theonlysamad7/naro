"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createPublicClient, http, keccak256, toBytes } from "viem";
import { useAccount } from "wagmi";
import { dianaTestnet } from "../../../../lib/diana";
import {
  createNaroAction,
  executeNaroActions,
  getNaroSmartAccountAddress,
  NaroOperation,
} from "../../../../lib/naro-smart-account";
import WalletButton from "../../../../components/WalletButton";

const publicClient = createPublicClient({
  chain: dianaTestnet,
  transport: http("https://evm-testnet.qore.host"),
});

const REJECTION_REASON_HASH = keccak256(
  toBytes("Rejected by bounty creator")
);

type Props = {
  bountyId: string;
  submissionId: string;
  onchainSubmissionId: string;
  creatorAddress: string;
};

export default function ReviewSubmissionButtons({
  bountyId,
  submissionId,
  onchainSubmissionId,
  creatorAddress,
}: Props) {
  const router = useRouter();
  const { address, isConnected } = useAccount();

  const [smartAccountAddress, setSmartAccountAddress] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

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

  const isCreator =
    Boolean(smartAccountAddress) &&
    /^0x[a-fA-F0-9]{40}$/.test(creatorAddress) &&
    smartAccountAddress!.toLowerCase() === creatorAddress.toLowerCase();

  async function review(action: "shortlist" | "reject") {
    setError("");
    setMessage("");

    if (!isConnected || !address || !smartAccountAddress) {
      setError("Connect your QoreX wallet and wait for your Naro smart account to load.");
      return;
    }

    if (!isCreator) {
      setError("Only the wallet that created this bounty can review submissions.");
      return;
    }

    if (!/^\d+$/.test(bountyId)) {
      setError("Invalid on-chain bounty ID.");
      return;
    }

    if (!onchainSubmissionId || !/^\d+$/.test(onchainSubmissionId)) {
      setError("This submission is missing its on-chain submission ID.");
      return;
    }

    const confirmation =
      action === "shortlist"
        ? "Shortlist this submission? This does not assign a prize or pay the contributor."
        : "Reject this submission on QoreChain Diana Testnet?";

    if (!window.confirm(confirmation)) return;

    setBusy(true);

    try {
      const execution = await executeNaroActions({
        actions: [
          createNaroAction(
            action === "shortlist"
              ? NaroOperation.ShortlistSubmission
              : NaroOperation.RejectSubmission,
            {
              bountyId: BigInt(bountyId),
              value1: BigInt(onchainSubmissionId),
              ...(action === "reject"
                ? { rejectionReasonHash: REJECTION_REASON_HASH }
                : {}),
            }
          ),
        ],
        summary:
          action === "shortlist"
            ? "Shortlist Naro bounty submission"
            : "Reject Naro bounty submission",
        onStatus: setMessage,
      });

      const transactionHash = execution.hash;
      setMessage("Transaction submitted. Waiting for Diana Testnet confirmation...");

      const receipt = await publicClient.waitForTransactionReceipt({
        hash: transactionHash,
      });

      if (receipt.status !== "success") {
        throw new Error("The on-chain review transaction failed.");
      }

      const response = await fetch("/api/submissions/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          submissionId,
          bountyId,
          action,
          transactionHash,
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result.error ||
            "The transaction succeeded, but the marketplace record could not be updated."
        );
      }

      setMessage(
        action === "shortlist"
          ? "Submission shortlisted. You can assign a prize position separately."
          : "Submission rejected on QoreChain Diana Testnet."
      );

      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Review failed. Check your wallet and try again."
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="w-full space-y-4">
      {error && (
        <div className="rounded-xl border border-red-500/20 bg-red-500/10 p-3 text-sm leading-6 text-red-400">
          {error}
        </div>
      )}

      {isConnected && smartAccountAddress && !isCreator && (
        <div className="rounded-xl border border-amber-500/20 bg-amber-500/10 p-3 text-sm leading-6 text-amber-500">
          Connect the QoreX wallet that created this bounty to review submissions.
        </div>
      )}

      {!isConnected && (
        <div className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--surface-secondary)] p-4">
          <div>
            <p className="text-sm font-semibold text-[var(--foreground)]">
              Creator authorization required
            </p>
            <p className="mt-1 text-xs leading-5 text-[var(--muted)]">
              Connect your QoreX wallet to review this submission through your Naro smart account.
            </p>
          </div>
          <WalletButton />
        </div>
      )}

      {isConnected && !smartAccountAddress && (
        <p className="rounded-xl border border-[var(--border)] bg-[var(--surface-secondary)] p-3 text-xs text-[var(--muted)]">
          Loading your Naro smart account...
        </p>
      )}

      {isConnected && isCreator && (
        <div className="space-y-3">
          <p className="text-xs text-[var(--muted)]">
            Your review is submitted on-chain. Shortlisting does not automatically assign a prize.
          </p>

          <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              disabled={busy}
              onClick={() => void review("reject")}
              className="rounded-xl border border-red-500/30 px-5 py-3 text-sm font-semibold text-red-400 transition hover:bg-red-500/10 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {busy ? "Processing..." : "Reject submission"}
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => void review("shortlist")}
              className="rounded-xl bg-[#6754D9] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#5844C7] disabled:cursor-not-allowed disabled:opacity-40"
            >
              {busy ? "Processing..." : "Shortlist submission"}
            </button>
          </div>
        </div>
      )}

      {message && (
        <div className="break-words rounded-xl border border-[#6754D9]/20 bg-[#6754D9]/10 p-3 text-sm leading-6 text-[#A99BFF]">
          {message}
        </div>
      )}
    </div>
  );
}
