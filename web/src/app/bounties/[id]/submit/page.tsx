"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  createPublicClient,
  formatUnits,
  http,
  keccak256,
  toBytes,
  type Address,
} from "viem";
import { useAccount } from "wagmi";
import {
  dianaTestnet,
  DIANA_ESCROW_ADDRESS,
  bountyEscrowV2AbiConfig,
} from "../../../../lib/diana";
import WalletButton from "../../../../components/WalletButton";
import {
  createNaroAction,
  executeNaroActions,
  getNaroSmartAccountAddress,
  NaroOperation,
} from "../../../../lib/naro-smart-account";

const publicClient = createPublicClient({
  chain: dianaTestnet,
  transport: http("https://evm-testnet.qore.host"),
});

type BountyInfo = {
  creator: Address;
  reward: bigint;
  deadline: bigint;
  status: number;
  title: string;
  description: string;
};

type PageState = "loading" | "ready" | "error";

export default function SubmitBountyPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const { address, isConnected } = useAccount();

  const [bounty, setBounty] = useState<BountyInfo | null>(null);
  const [pageState, setPageState] = useState<PageState>("loading");
  const [pageError, setPageError] = useState("");
  const [alreadySubmitted, setAlreadySubmitted] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [proof, setProof] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const [txHash, setTxHash] = useState("");
  const [smartAccountAddress, setSmartAccountAddress] =
    useState<Address | null>(null);

  const bountyId = /^\d+$/.test(id || "") ? BigInt(id) : null;

  const isCreator =
    !!smartAccountAddress &&
    !!bounty &&
    smartAccountAddress.toLowerCase() === bounty.creator.toLowerCase();

  const loadBounty = useCallback(async () => {
    if (bountyId === null) {
      setPageError("This bounty ID is invalid.");
      setPageState("error");
      return;
    }

    try {
      setPageState("loading");
      setPageError("");

      const result = await publicClient.readContract({
        address: DIANA_ESCROW_ADDRESS,
        abi: bountyEscrowV2AbiConfig,
        functionName: "bounties",
        args: [bountyId],
      });

      const onchain = result as unknown as readonly [
        bigint, Address, bigint, bigint, bigint, bigint, bigint,
        bigint, bigint, bigint, bigint, bigint, bigint, number,
        `0x${string}`, boolean, boolean, boolean,
      ];

      const [
        returnedId, creator, reward, deadline,
        , , , , , , , , , status,
      ] = onchain;

      if (
        returnedId === BigInt(0) ||
        creator.toLowerCase() === "0x0000000000000000000000000000000000000000"
      ) {
        throw new Error("This bounty could not be found on Diana Testnet.");
      }

      const response = await fetch(
        `/api/bounties/${encodeURIComponent(String(bountyId))}`,
        { cache: "no-store" }
      );
      const payload = await response.json();

      if (!response.ok || !payload?.bounty) {
        throw new Error("The on-chain bounty exists, but its marketplace details could not be loaded.");
      }

      const saved = payload.bounty;
      const savedTitle = String(saved.title ?? "").trim();
      const savedDescription = String(saved.description ?? "");

      if (!savedTitle) throw new Error("The saved bounty title is missing.");

      setBounty({
        creator,
        reward,
        deadline,
        status: Number(status),
        title: savedTitle,
        description: savedDescription,
      });
      setPageState("ready");
    } catch (error) {
      setPageError(
        error instanceof Error
          ? error.message
          : "Unable to load this bounty from Diana Testnet."
      );
      setPageState("error");
    }
  }, [bountyId]);

  useEffect(() => {
    void loadBounty();
  }, [loadBounty]);

  useEffect(() => {
    let cancelled = false;
    setSmartAccountAddress(null);

    async function loadSmartAccountAddress() {
      if (!address) return;
      try {
        const account = await getNaroSmartAccountAddress(address);
        if (!cancelled) setSmartAccountAddress(account);
      } catch (error) {
        console.error("Unable to load Naro smart account:", error);
        if (!cancelled) setSmartAccountAddress(null);
      }
    }

    void loadSmartAccountAddress();
    return () => {
      cancelled = true;
    };
  }, [address]);

  useEffect(() => {
    let cancelled = false;
    setAlreadySubmitted(false);

    async function checkSubmission() {
      if (!smartAccountAddress || bountyId === null) return;
      try {
        const submitted = await publicClient.readContract({
          address: DIANA_ESCROW_ADDRESS,
          abi: bountyEscrowV2AbiConfig,
          functionName: "hasSubmitted",
          args: [bountyId, smartAccountAddress],
        });
        if (!cancelled) setAlreadySubmitted(Boolean(submitted));
      } catch {
        if (!cancelled) setAlreadySubmitted(false);
      }
    }

    void checkSubmission();
    return () => {
      cancelled = true;
    };
  }, [smartAccountAddress, bountyId]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    setTxHash("");

    if (!isConnected || !address || !smartAccountAddress) {
      setMessage("Connect QoreX and wait for your Naro smart account to load.");
      return;
    }

    if (!bounty || bountyId === null) {
      setMessage("Bounty details are not available yet.");
      return;
    }

    if (isCreator) {
      setMessage("You created this bounty and cannot submit work to it.");
      return;
    }

    if (alreadySubmitted) {
      setMessage("This smart account has already submitted work to this bounty.");
      return;
    }

    if (bounty.status !== 0) {
      setMessage("This bounty is no longer open for submissions.");
      return;
    }

    if (BigInt(Math.floor(Date.now() / 1000)) >= bounty.deadline) {
      setMessage("The submission deadline has passed.");
      return;
    }

    if (!title.trim() || !description.trim() || !proof.trim()) {
      setMessage("Complete all fields before submitting.");
      return;
    }

    let proofUrl: URL;
    try {
      proofUrl = new URL(proof.trim());
      if (!["http:", "https:"].includes(proofUrl.protocol)) {
        throw new Error("Invalid URL");
      }
    } catch {
      setMessage("Enter a valid proof link starting with https:// or http://.");
      return;
    }

    const contentPayload = {
      title: title.trim(),
      description: description.trim(),
      proof: proofUrl.toString(),
    };
    const contentHash = keccak256(toBytes(JSON.stringify(contentPayload)));

    try {
      setSubmitting(true);
      const execution = await executeNaroActions({
        actions: [
          createNaroAction(NaroOperation.SubmitWork, {
            bountyId,
            contentHash,
          }),
        ],
        summary: "Submit work to Naro bounty",
        onStatus: setMessage,
      });

      const hash = execution.hash;
      setTxHash(hash);
      setMessage("Transaction sent. Waiting for Diana Testnet confirmation…");

      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      if (receipt.status !== "success") {
        throw new Error("The transaction reverted on Diana Testnet.");
      }

      setAlreadySubmitted(true);
      setMessage("Transaction confirmed. Saving your submission to the marketplace…");

      let syncResponse: Response;
      let syncData: { error?: string } = {};

      try {
        syncResponse = await fetch("/api/submissions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            bountyId: bountyId.toString(),
            walletAddress: address,
            transactionHash: hash,
            title: contentPayload.title,
            description: contentPayload.description,
            proof: contentPayload.proof,
          }),
        });
        syncData = await syncResponse.json().catch(() => ({}));
      } catch {
        setMessage(
          "Your work is confirmed on Diana Testnet, but marketplace syncing failed. Your on-chain submission remains recorded. Transaction: " + hash
        );
        return;
      }

      if (!syncResponse.ok) {
        setMessage(
          "Your work is confirmed on Diana Testnet, but marketplace syncing failed: " +
            (syncData.error || "Please contact the bounty creator with your transaction hash.") +
            " Transaction: " + hash
        );
        return;
      }

      setMessage("Your work has been submitted on Diana Testnet and saved to the marketplace.");
      setTitle("");
      setDescription("");
      setProof("");
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "The submission transaction failed. Please try again."
      );
    } finally {
      setSubmitting(false);
    }
  }

  const deadlinePassed =
    !!bounty && BigInt(Math.floor(Date.now() / 1000)) >= bounty.deadline;

  const canSubmit =
    !!bounty &&
    !!smartAccountAddress &&
    bounty.status === 0 &&
    !deadlinePassed &&
    !isCreator &&
    !alreadySubmitted;

  return (
    <main className="naro-main">
      <div className="mx-auto w-full max-w-3xl space-y-6">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#A99BFF]">
              Contributor workspace
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-[var(--foreground)] sm:text-3xl">
              Submit your work
            </h1>
          </div>
          <Link
            href={`/bounties/${id}`}
            className="shrink-0 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-xs font-semibold text-[var(--foreground)] transition hover:border-[#6754D9] sm:text-sm"
          >
            ← Back to bounty
          </Link>
        </div>

        {pageState === "loading" && (
          <div className="naro-surface p-6">
            <p className="text-sm text-[var(--muted)]">
              Loading bounty details from QoreChain Diana Testnet…
            </p>
          </div>
        )}

        {pageState === "error" && (
          <div className="rounded-2xl border border-red-500/20 bg-red-500/10 p-5">
            <h2 className="font-bold text-red-400">Unable to load bounty</h2>
            <p className="mt-2 break-words text-sm leading-6 text-red-400">
              {pageError}
            </p>
            <button
              type="button"
              onClick={() => void loadBounty()}
              className="mt-4 rounded-xl bg-[#6754D9] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#5844C7]"
            >
              Try again
            </button>
          </div>
        )}

        {pageState === "ready" && bounty && (
          <>
            <section className="naro-surface overflow-hidden">
              <div className="border-b border-[var(--border)] p-5 sm:p-6">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-[#6754D9]/10 px-3 py-1 text-xs font-semibold text-[#A99BFF]">
                    {formatUnits(bounty.reward, 18)} QOR reward
                  </span>
                  <span className="rounded-full bg-[var(--surface-secondary)] px-3 py-1 text-xs font-medium text-[var(--muted)]">
                    QoreChain Diana Testnet
                  </span>
                  <span className="rounded-full bg-[var(--surface-secondary)] px-3 py-1 text-xs font-medium text-[var(--muted)]">
                    Bounty #{id}
                  </span>
                </div>

                <h2 className="mt-4 text-xl font-bold leading-tight text-[var(--foreground)] sm:text-2xl">
                  {bounty.title}
                </h2>

                {bounty.description && (
                  <div className="mt-5 rounded-xl bg-[var(--surface-secondary)] p-4">
                    <h3 className="text-sm font-semibold text-[var(--foreground)]">
                      About this bounty
                    </h3>
                    <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-[var(--muted)]">
                      {bounty.description}
                    </p>
                  </div>
                )}
              </div>

              <div className="p-5 sm:p-6">
                <div className="mb-5">
                  <h3 className="font-bold text-[var(--foreground)]">
                    Your submission
                  </h3>
                  <p className="mt-1 text-sm leading-6 text-[var(--muted)]">
                    Describe what you completed and provide a working link so the bounty creator can review your work.
                  </p>
                </div>

                {isCreator && (
                  <div className="mb-5 rounded-xl border border-amber-500/20 bg-amber-500/10 p-4">
                    <h3 className="font-semibold text-amber-500">
                      You created this bounty
                    </h3>
                    <p className="mt-1 text-sm leading-6 text-amber-500">
                      The creator cannot submit work to their own bounty. You can review submissions from other contributors instead.
                    </p>
                  </div>
                )}

                {!isCreator && alreadySubmitted && (
                  <div className="mb-5 rounded-xl border border-[#6754D9]/20 bg-[#6754D9]/10 p-4">
                    <h3 className="font-semibold text-[#A99BFF]">
                      Submission already recorded
                    </h3>
                    <p className="mt-1 text-sm leading-6 text-[var(--muted)]">
                      This wallet has already submitted work to this bounty. The contract permits one submission per wallet per bounty.
                    </p>
                  </div>
                )}

                {bounty.status !== 0 && (
                  <div className="mb-5 rounded-xl border border-[var(--border)] bg-[var(--surface-secondary)] p-4">
                    <h3 className="font-semibold text-[var(--foreground)]">
                      Bounty is not open
                    </h3>
                    <p className="mt-1 text-sm text-[var(--muted)]">
                      This bounty is no longer accepting submissions.
                    </p>
                  </div>
                )}

                {!isCreator && deadlinePassed && bounty.status === 0 && (
                  <div className="mb-5 rounded-xl border border-amber-500/20 bg-amber-500/10 p-4">
                    <h3 className="font-semibold text-amber-500">
                      Submission deadline passed
                    </h3>
                    <p className="mt-1 text-sm text-amber-500">
                      This bounty is no longer accepting submissions.
                    </p>
                  </div>
                )}

                {canSubmit && (
                  <form onSubmit={handleSubmit} className="space-y-5">
                    {!isConnected && (
                      <div className="rounded-xl border border-amber-500/20 bg-amber-500/10 p-4">
                        <p className="text-sm text-amber-500">
                          Connect your QoreX wallet before submitting work.
                        </p>
                        <div className="mt-3">
                          <WalletButton />
                        </div>
                      </div>
                    )}

                    {isConnected && !smartAccountAddress && (
                      <p className="rounded-xl border border-[var(--border)] bg-[var(--surface-secondary)] p-3 text-sm text-[var(--muted)]">
                        Loading your Naro smart account…
                      </p>
                    )}

                    <div className="space-y-5">
                      <div>
                        <label
                          htmlFor="title"
                          className="mb-2 block text-sm font-semibold text-[var(--foreground)]"
                        >
                          Submission title
                        </label>
                        <input
                          id="title"
                          value={title}
                          onChange={(event) => setTitle(event.target.value)}
                          required
                          maxLength={120}
                          placeholder="Give your submission a clear title"
                          className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-secondary)] px-4 py-3 text-sm text-[var(--foreground)] outline-none transition placeholder:text-[var(--muted)] focus:border-[#6754D9] focus:ring-2 focus:ring-[#6754D9]/20"
                        />
                        <p className="mt-1.5 text-right text-xs text-[var(--muted)]">
                          {title.length}/120
                        </p>
                      </div>

                      <div>
                        <label
                          htmlFor="description"
                          className="mb-2 block text-sm font-semibold text-[var(--foreground)]"
                        >
                          Describe your work
                        </label>
                        <textarea
                          id="description"
                          value={description}
                          onChange={(event) => setDescription(event.target.value)}
                          rows={7}
                          required
                          maxLength={5000}
                          placeholder="Explain what you completed and anything the reviewer should know…"
                          className="w-full resize-y rounded-xl border border-[var(--border)] bg-[var(--surface-secondary)] px-4 py-3 text-sm leading-6 text-[var(--foreground)] outline-none transition placeholder:text-[var(--muted)] focus:border-[#6754D9] focus:ring-2 focus:ring-[#6754D9]/20"
                        />
                        <p className="mt-1.5 text-right text-xs text-[var(--muted)]">
                          {description.length}/5000
                        </p>
                      </div>

                      <div>
                        <label
                          htmlFor="proof"
                          className="mb-2 block text-sm font-semibold text-[var(--foreground)]"
                        >
                          Proof / link
                        </label>
                        <input
                          id="proof"
                          type="url"
                          value={proof}
                          onChange={(event) => setProof(event.target.value)}
                          required
                          placeholder="https://github.com/... or https://..."
                          className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-secondary)] px-4 py-3 text-sm text-[var(--foreground)] outline-none transition placeholder:text-[var(--muted)] focus:border-[#6754D9] focus:ring-2 focus:ring-[#6754D9]/20"
                        />
                        <p className="mt-2 text-xs leading-5 text-[var(--muted)]">
                          Add a repository, document, demo, or another link that demonstrates your work.
                        </p>
                      </div>
                    </div>

                    <div className="rounded-xl border border-[#6754D9]/20 bg-[#6754D9]/10 p-4">
                      <p className="text-sm font-semibold text-[#A99BFF]">
                        Before submitting
                      </p>
                      <p className="mt-1 text-xs leading-5 text-[var(--muted)]">
                        Check that your submission is complete and your proof link works. Submitting requires a wallet transaction and QOR gas on Diana Testnet.
                      </p>
                    </div>

                    <button
                      type="submit"
                      disabled={submitting || !isConnected || !smartAccountAddress}
                      className="w-full rounded-xl bg-[#6754D9] px-5 py-3.5 text-sm font-bold text-white shadow-sm transition hover:bg-[#5844C7] disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      {submitting
                        ? "Submitting on Diana Testnet…"
                        : "Submit work on-chain"}
                    </button>
                  </form>
                )}

                {message && (
                  <div
                    aria-live="polite"
                    className="mt-5 break-words rounded-xl border border-[#6754D9]/20 bg-[#6754D9]/10 p-4 text-sm leading-6 text-[var(--foreground)]"
                  >
                    {message}
                    {txHash && (
                      <p className="mt-3">
                        <a
                          href={`https://explore.qore.network/tx/${txHash}`}
                          target="_blank"
                          rel="noreferrer"
                          className="font-semibold text-[#A99BFF] underline underline-offset-4"
                        >
                          View transaction on QoreChain Explorer
                        </a>
                      </p>
                    )}
                  </div>
                )}
              </div>
            </section>

            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-secondary)] p-4">
              <p className="text-xs leading-6 text-[var(--muted)]">
                Submissions are recorded on QoreChain Diana Testnet. Submission details are linked to the on-chain record using a cryptographic content hash. Rewards are released through the bounty&apos;s review and payout process.
              </p>
            </div>
          </>
        )}
      </div>
    </main>
  );
}
