"use client";

import { executeNaroActions, createNaroAction, NaroOperation } from "../../lib/naro-smart-account";
import { useState, type FormEvent } from "react";
import Link from "next/link";
import {
  createPublicClient,
  http,
  parseEventLogs,
  parseUnits,
  formatUnits,
  keccak256,
  toBytes,
  type Address,
  type Hex,
} from "viem";
import { useAccount, useChainId, useSwitchChain } from "wagmi";
import {
  dianaTestnet,
  DIANA_ESCROW_ADDRESS,
  bountyEscrowV2AbiConfig,
} from "../../lib/diana";

const publicClient = createPublicClient({
  chain: dianaTestnet,
  transport: http("https://evm-testnet.qore.host"),
});

const inputClass =
  "w-full rounded-xl border border-[var(--naro-border)] bg-[var(--naro-input)] px-4 py-3 text-sm text-[var(--naro-text)] outline-none transition placeholder:text-[var(--naro-muted)] focus:border-[#6754D9] focus:ring-2 focus:ring-[#6754D9]/15";

const labelClass = "mb-2 block text-sm font-semibold text-[var(--naro-text)]";
const panelClass =
  "rounded-2xl border border-[var(--naro-border)] bg-[var(--naro-card)] p-5 shadow-sm sm:p-7";

function getOrdinal(index: number) {
  if (index === 0) return "1st place";
  if (index === 1) return "2nd place";
  if (index === 2) return "3rd place";
  return `${index + 1}th place`;
}

export default function CreateBountyPage() {
  const { address, isConnected } = useAccount();
  const chainId = useChainId();
  const { switchChain, isPending: isSwitching } = useSwitchChain();

  const [winnerCount, setWinnerCount] = useState(1);
  const [distribution, setDistribution] = useState<"equal" | "custom">("equal");
  const [rewardAmount, setRewardAmount] = useState("");
  const [percentages, setPercentages] = useState<number[]>([100]);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("");
  const [deadline, setDeadline] = useState("");
  const [description, setDescription] = useState("");
  const [requirements, setRequirements] = useState("");
  const [busy, setBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [createdBountyId, setCreatedBountyId] = useState<string | null>(null);

  const percentageTotal = percentages.reduce((sum, value) => sum + value, 0);

  const previewTotal = (() => {
    try {
      return parseUnits(rewardAmount || "0", 18);
    } catch {
      return 0n;
    }
  })();

  const previewPrizeAmounts = (() => {
    if (previewTotal <= 0n) return [];

    if (distribution === "equal") {
      const base = previewTotal / BigInt(winnerCount);
      const remainder = previewTotal % BigInt(winnerCount);
      return Array.from(
        { length: winnerCount },
        (_, index) => base + (BigInt(index) < remainder ? 1n : 0n)
      );
    }

    let allocated = 0n;
    return percentages.map((percentage, index) => {
      const amount =
        index === winnerCount - 1
          ? previewTotal - allocated
          : (previewTotal * BigInt(percentage || 0)) / 100n;
      allocated += amount;
      return amount;
    });
  })();

  const previewHasRemainder =
    distribution === "equal" &&
    previewTotal > 0n &&
    previewTotal % BigInt(winnerCount) !== 0n;

  function formatPreviewAmount(amount: bigint) {
    return formatUnits(amount, 18).replace(
      /(\.\d*?[1-9])0+$|\.0+$/,
      "$1"
    );
  }

  function updateWinnerCount(value: number) {
    const count = Math.max(1, Math.min(100, value || 1));
    setWinnerCount(count);
    const base = Math.floor(100 / count);
    setPercentages(
      Array.from({ length: count }, (_, index) =>
        index === count - 1 ? 100 - base * (count - 1) : base
      )
    );
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage("");
    setStatusMessage("");
    setCreatedBountyId(null);

    if (!isConnected || !address) {
      setErrorMessage("Connect your wallet before creating a bounty.");
      return;
    }

    if (chainId !== 9800) {
      try {
        switchChain({ chainId: 9800 });
        setErrorMessage("Switch to QoreChain Diana Testnet, then submit again.");
      } catch {
        setErrorMessage("Please switch your wallet to QoreChain Diana Testnet.");
      }
      return;
    }

    if (!title.trim() || !category || !description.trim()) {
      setErrorMessage("Complete the required bounty details.");
      return;
    }

    if (!/^\d+(\.\d{1,6})?$/.test(rewardAmount)) {
      setErrorMessage("Enter a valid QOR amount with at most 18 decimal places.");
      return;
    }

    if (distribution === "custom" && percentageTotal !== 100) {
      setErrorMessage("Custom percentages must add up to exactly 100%.");
      return;
    }

    if (
      distribution === "custom" &&
      percentages.some((value) => !Number.isInteger(value) || value <= 0)
    ) {
      setErrorMessage("Every custom percentage must be a positive whole number.");
      return;
    }

    const deadlineSeconds = Math.floor(new Date(deadline).getTime() / 1000);

    if (
      !deadline ||
      !Number.isFinite(deadlineSeconds) ||
      deadlineSeconds <= Math.floor(Date.now() / 1000)
    ) {
      setErrorMessage("Choose a deadline in the future.");
      return;
    }

    let reward: bigint;
    try {
      reward = parseUnits(rewardAmount, 18);
    } catch {
      setErrorMessage("Enter a valid QOR reward amount.");
      return;
    }

    if (reward < BigInt(winnerCount) * 10n ** 18n) {
      setErrorMessage("The reward must be at least 1 QOR per winner.");
      return;
    }

    setBusy(true);

    try {
      setStatusMessage("Checking your native QOR balance…");
      const balance = await publicClient.getBalance({
        address: address as Address,
      });

      if (balance < reward) {
        setErrorMessage(
          "Insufficient QOR balance. You need " +
            rewardAmount +
            " QOR, but your wallet has " +
            formatUnits(balance, 18) +
            " QOR."
        );
        return;
      }

      const prizeAmounts: bigint[] = [];

      if (distribution === "equal") {
        const baseAmount = reward / BigInt(winnerCount);
        const remainder = reward % BigInt(winnerCount);

        for (let i = 0; i < winnerCount; i++) {
          prizeAmounts.push(
            baseAmount + (BigInt(i) < remainder ? 1n : 0n)
          );
        }
      } else {
        let allocated = 0n;

        for (let i = 0; i < winnerCount; i++) {
          const amount =
            i === winnerCount - 1
              ? reward - allocated
              : (reward * BigInt(percentages[i])) / 100n;

          prizeAmounts.push(amount);
          allocated += amount;
        }
      }

      if (prizeAmounts.some((amount) => amount <= 0n)) {
        setErrorMessage("Each prize position must receive a positive QOR amount.");
        return;
      }

      const initialReviewPeriod = 7n * 24n * 60n * 60n;

      const metadata = {
        title: title.trim(),
        category,
        description: description.trim(),
        requirements: requirements.trim(),
        rewardAmount,
        deadline,
        deadlineSeconds,
        winnerCount,
        distribution,
        percentages: distribution === "custom" ? percentages : [],
      };

      const metadataJson = JSON.stringify(metadata);
      const metadataHash = keccak256(toBytes(metadataJson));

      setStatusMessage(
        "Preparing your QoreX-authorized smart-account transaction…"
      );

      const action = createNaroAction(NaroOperation.CreateBounty, {
        bountyDeadline: BigInt(deadlineSeconds),
        initialReviewPeriod,
        prizeAmounts,
        metadataHash,
      });

      const execution = await executeNaroActions({
        actions: [action],
        summary: "Create Naro bounty",
        fundingAmount: reward,
        onStatus: setStatusMessage,
      });

      const creationHash = execution.hash;
      const smartAccountAddress = execution.account;

      setStatusMessage("Waiting for Diana Testnet confirmation…");

      const receipt = await publicClient.waitForTransactionReceipt({
        hash: creationHash,
      });

      if (receipt.status !== "success") {
        throw new Error("The bounty creation transaction failed.");
      }

      const events = parseEventLogs({
        abi: bountyEscrowV2AbiConfig,
        logs: receipt.logs,
        eventName: "BountyCreated",
        strict: false,
      }) as unknown as Array<{
        address: Address;
        args: {
          bountyId: bigint;
          creator: Address;
          reward: bigint;
          deadline: bigint;
          reviewEndsAt: bigint;
          winnerCount: bigint;
          metadataHash: Hex;
        };
      }>;

      const createdEvent = events.find(
        (log) =>
          log.address.toLowerCase() === DIANA_ESCROW_ADDRESS.toLowerCase() &&
          log.args.creator?.toLowerCase() === smartAccountAddress.toLowerCase() &&
          log.args.metadataHash.toLowerCase() === metadataHash.toLowerCase()
      );

      if (!createdEvent || createdEvent.args.bountyId === undefined) {
        setStatusMessage(
          "Transaction confirmed, but the creation event could not be read. " +
            "Check Diana Explorer: https://explore.qore.network/tx/" +
            creationHash
        );
        return;
      }

      const bountyId = createdEvent.args.bountyId.toString();

      setStatusMessage(
        "Verifying transaction and saving bounty to the marketplace…"
      );

      const syncResponse = await fetch("/api/bounties/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          creationHash,
          bountyId,
          creator: smartAccountAddress,
          owner: address,
          title: title.trim(),
          category,
          rewardAmount,
          deadline,
          deadlineSeconds,
          description: description.trim(),
          requirements: requirements.trim(),
          winnerCount,
          distribution,
          percentages: distribution === "custom" ? percentages : [],
          prizeAmounts: prizeAmounts.map(String),
          metadataJson,
        }),
      });

      const syncResult = await syncResponse.json().catch(() => ({}));
      setCreatedBountyId(bountyId);

      if (!syncResponse.ok) {
        setStatusMessage(
          "Your bounty was created on Diana Testnet, but marketplace syncing failed: " +
            (syncResult.error || "Unknown database error") +
            ". Transaction: https://explore.qore.network/tx/" +
            creationHash
        );
        return;
      }

      setStatusMessage(
        "Your bounty has been created on QoreChain Diana Testnet and saved to the marketplace."
      );
    } catch (error) {
      console.error("Diana bounty creation failed:", error);

      const message =
        error instanceof Error ? error.message : "An unexpected error occurred.";

      if (/user rejected|user denied|rejected the request/i.test(message)) {
        setErrorMessage(
          "Transaction cancelled in your wallet. Your form details are still here."
        );
      } else {
        setErrorMessage(message.slice(0, 450));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="naro-main min-h-screen">
      <div className="mx-auto max-w-5xl">
        <div className="mb-8">
          <Link
            href="/"
            className="mb-5 inline-flex items-center gap-2 text-sm font-semibold text-[var(--naro-muted)] transition hover:text-[#6754D9]"
          >
            <span aria-hidden="true">←</span> Back to marketplace
          </Link>

          <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#8B7BE8]">
                Creator workspace
              </p>
              <h1 className="mt-2 text-3xl font-bold tracking-tight text-[var(--naro-text)] sm:text-4xl">
                Create a bounty
              </h1>
              <p className="mt-3 max-w-2xl text-sm leading-6 text-[var(--naro-muted)]">
                Define the task, set the reward, and publish it to the
                QoreChain marketplace.
              </p>
            </div>

            <div className="flex items-center gap-2 self-start rounded-full border border-[#6754D9]/20 bg-[#6754D9]/[0.07] px-3 py-2 text-xs font-semibold text-[#A99BFF] sm:self-auto">
              <span className="h-2 w-2 rounded-full bg-[#8B7BE8]" />
              Diana Testnet · QOR
            </div>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
          <div className="space-y-6">
            <section className={panelClass}>
              <div className="mb-6 flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#6754D9]/10 text-lg text-[#A99BFF]">
                  01
                </div>
                <div>
                  <h2 className="text-base font-bold text-[var(--naro-text)]">
                    Bounty details
                  </h2>
                  <p className="mt-1 text-xs leading-5 text-[var(--naro-muted)]">
                    Give contributors a clear understanding of the work.
                  </p>
                </div>
              </div>

              <div>
                <label htmlFor="title" className={labelClass}>
                  Bounty title
                </label>
                <input
                  id="title"
                  type="text"
                  required
                  maxLength={120}
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  placeholder="e.g. Build a wallet integration"
                  className={inputClass}
                />
              </div>

              <div className="mt-5 grid gap-5 sm:grid-cols-2">
                <div>
                  <label htmlFor="category" className={labelClass}>
                    Category
                  </label>
                  <select
                    id="category"
                    required
                    value={category}
                    onChange={(event) => setCategory(event.target.value)}
                    className={inputClass}
                  >
                    <option value="" disabled>Select category</option>
                    <option value="Development">Development</option>
                    <option value="Design">Design</option>
                    <option value="Writing">Writing</option>
                    <option value="Research">Research</option>
                    <option value="Bug Hunt">Bug Hunt</option>
                    <option value="Marketing">Marketing</option>
                    <option value="Other">Other</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="reward" className={labelClass}>
                    Total reward (QOR)
                  </label>
                  <input
                    id="reward"
                    placeholder="Enter reward amount"
                    type="number"
                    min="0.000001"
                    step="0.000001"
                    required
                    value={rewardAmount}
                    onChange={(event) => setRewardAmount(event.target.value)}
                    className={inputClass}
                  />
                </div>
              </div>
            </section>

            <section className={panelClass}>
              <div className="mb-6 flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#6754D9]/10 text-lg text-[#A99BFF]">
                  02
                </div>
                <div>
                  <h2 className="text-base font-bold text-[var(--naro-text)]">
                    Prize structure
                  </h2>
                  <p className="mt-1 text-xs leading-5 text-[var(--naro-muted)]">
                    Choose how the total reward is divided among winners.
                  </p>
                </div>
              </div>

              <div className="grid gap-5 sm:grid-cols-2">
                <div>
                  <label htmlFor="winnerCount" className={labelClass}>
                    Number of winners
                  </label>
                  <input
                    id="winnerCount"
                    type="number"
                    min="1"
                    max="100"
                    required
                    value={winnerCount}
                    onChange={(event) =>
                      updateWinnerCount(Number(event.target.value))
                    }
                    className={inputClass}
                  />
                </div>

                <div>
                  <label htmlFor="distribution" className={labelClass}>
                    Reward distribution
                  </label>
                  <select
                    id="distribution"
                    value={distribution}
                    onChange={(event) =>
                      setDistribution(event.target.value as "equal" | "custom")
                    }
                    className={inputClass}
                  >
                    <option value="equal">Equal split</option>
                    <option value="custom">Custom percentages</option>
                  </select>
                </div>
              </div>

              {distribution === "custom" && (
                <div className="mt-6 rounded-xl border border-[var(--naro-border)] bg-[var(--naro-soft)] p-4">
                  <h3 className="text-sm font-semibold text-[var(--naro-text)]">
                    Set each winner&apos;s percentage
                  </h3>
                  <p className="mt-1 text-xs text-[var(--naro-muted)]">
                    All percentages must add up to exactly 100%.
                  </p>

                  <div className="mt-4 space-y-3">
                    {percentages.map((percentage, index) => (
                      <div
                        key={index}
                        className="grid grid-cols-2 items-center gap-3"
                      >
                        <label
                          htmlFor={`percentage-${index}`}
                          className="text-sm text-[var(--naro-text)]"
                        >
                          {getOrdinal(index)}
                        </label>
                        <div className="relative">
                          <input
                            id={`percentage-${index}`}
                            type="number"
                            min="1"
                            max="100"
                            step="1"
                            required
                            value={percentage}
                            onChange={(event) => {
                              const next = [...percentages];
                              next[index] = Number(event.target.value);
                              setPercentages(next);
                            }}
                            className={`${inputClass} pr-8`}
                          />
                          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-[var(--naro-muted)]">
                            %
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>

                  <p
                    className={`mt-4 text-xs font-semibold ${
                      percentageTotal === 100
                        ? "text-[#A99BFF]"
                        : "text-red-500"
                    }`}
                  >
                    Total: {percentageTotal}%{" "}
                    {percentageTotal === 100
                      ? "✓"
                      : "— must equal 100%"}
                  </p>
                </div>
              )}

              <div className="mt-6 rounded-xl border border-[var(--naro-border)] bg-[var(--naro-soft)] p-4">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-sm font-bold text-[var(--naro-text)]">
                    Payout preview
                  </h3>
                  <span className="text-xs text-[var(--naro-muted)]">
                    {winnerCount} position{winnerCount === 1 ? "" : "s"}
                  </span>
                </div>
                <div className="mt-4 space-y-3">
                  {Array.from({ length: winnerCount }, (_, index) => {
                    const share = previewPrizeAmounts[index] ?? 0n;
                    return (
                      <div
                        key={index}
                        className="flex items-center justify-between gap-3 text-sm"
                      >
                        <span className="text-[var(--naro-muted)]">
                          {getOrdinal(index)}
                          {distribution === "custom"
                            ? ` · ${percentages[index] || 0}%`
                            : ""}
                        </span>
                        <span className="font-semibold tabular-nums text-[var(--naro-text)]">
                          {formatPreviewAmount(share)} QOR
                        </span>
                      </div>
                    );
                  })}
                </div>
                {previewHasRemainder && (
                  <p className="mt-3 text-xs leading-5 text-[var(--naro-muted)]">
                    Any smallest-unit remainder is allocated to the first
                    prize positions.
                  </p>
                )}
              </div>
            </section>

            <section className={panelClass}>
              <div className="mb-6 flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#6754D9]/10 text-lg text-[#A99BFF]">
                  03
                </div>
                <div>
                  <h2 className="text-base font-bold text-[var(--naro-text)]">
                    Timeline and brief
                  </h2>
                  <p className="mt-1 text-xs leading-5 text-[var(--naro-muted)]">
                    Set the deadline and explain exactly what contributors
                    should deliver.
                  </p>
                </div>
              </div>

              <div>
                <label htmlFor="deadline" className={labelClass}>
                  Submission deadline
                </label>
                <input
                  id="deadline"
                  type="datetime-local"
                  required
                  value={deadline}
                  onChange={(event) => setDeadline(event.target.value)}
                  className={inputClass}
                />
                <p className="mt-2 text-xs leading-5 text-[var(--naro-muted)]">
                  Contributors must submit their work before this deadline.
                </p>
              </div>

              <div className="mt-5">
                <label htmlFor="description" className={labelClass}>
                  Task description
                </label>
                <textarea
                  id="description"
                  required
                  rows={5}
                  maxLength={4000}
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  placeholder="Explain what needs to be done, what you expect, and how the work will be evaluated."
                  className={inputClass}
                />
                <p className="mt-1 text-right text-xs text-[var(--naro-muted)]">
                  {description.length}/4000
                </p>
              </div>

              <div className="mt-5">
                <label htmlFor="requirements" className={labelClass}>
                  Additional requirements
                  <span className="ml-2 font-normal text-[var(--naro-muted)]">
                    Optional
                  </span>
                </label>
                <textarea
                  id="requirements"
                  rows={3}
                  maxLength={1500}
                  value={requirements}
                  onChange={(event) => setRequirements(event.target.value)}
                  placeholder="Include submission instructions, links, or required formats."
                  className={inputClass}
                />
              </div>
            </section>

            <section className="rounded-2xl border border-[#6754D9]/20 bg-[#6754D9]/[0.07] p-5 sm:p-6">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#6754D9]/15 text-xl text-[#A99BFF]">
                  ◈
                </div>
                <div>
                  <h2 className="font-bold text-[var(--naro-text)]">
                    On-chain QOR escrow
                  </h2>
                  <p className="mt-2 text-sm leading-6 text-[var(--naro-muted)]">
                    Your full reward is funded through your Naro smart account
                    on QoreChain Diana Testnet. Make sure your account has
                    enough QOR for the reward and network gas.
                  </p>
                  <p className="mt-2 text-xs leading-5 text-[var(--naro-muted)]">
                    Review the reward and prize distribution carefully before
                    confirming the transaction in your QoreX-authorized wallet.
                  </p>
                </div>
              </div>
            </section>

            {errorMessage && (
              <div
                role="alert"
                className="break-words rounded-xl border border-red-500/20 bg-red-500/[0.07] p-4 text-sm leading-6 text-red-500"
              >
                {errorMessage}
              </div>
            )}

            {statusMessage && (
              <div
                role="status"
                className="break-words rounded-xl border border-[var(--naro-border)] bg-[var(--naro-card)] p-4 text-sm leading-6 text-[var(--naro-muted)]"
              >
                <div className="flex items-start gap-3">
                  {busy && (
                    <span className="mt-1 h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-[#6754D9]/25 border-t-[#A99BFF]" />
                  )}
                  <span>{statusMessage}</span>
                </div>
              </div>
            )}

            {createdBountyId && (
              <div className="rounded-2xl border border-[#6754D9]/25 bg-[#6754D9]/[0.07] p-5">
                <div className="flex items-center gap-2">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#6754D9]/15 text-sm text-[#A99BFF]">
                    ✓
                  </span>
                  <p className="font-semibold text-[var(--naro-text)]">
                    Bounty created successfully
                  </p>
                </div>
                <p className="mt-3 text-sm text-[var(--naro-muted)]">
                  Bounty ID:{" "}
                  <span className="font-semibold tabular-nums text-[var(--naro-text)]">
                    {createdBountyId}
                  </span>
                </p>
                <Link
                  href={`/bounties/${createdBountyId}`}
                  className="mt-4 inline-flex items-center justify-center rounded-xl bg-[#6754D9] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#5945c5]"
                >
                  View your bounty <span className="ml-2">→</span>
                </Link>
              </div>
            )}

            <button
              type="submit"
              disabled={busy || Boolean(createdBountyId)}
              className="flex w-full items-center justify-center rounded-xl bg-[#6754D9] px-5 py-4 text-sm font-bold text-white shadow-lg shadow-[#6754D9]/15 transition hover:bg-[#5945c5] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {busy
                ? "Processing transaction…"
                : createdBountyId
                  ? "Bounty created"
                  : "Create bounty & escrow QOR"}
            </button>

            <p className="text-center text-xs leading-5 text-[var(--naro-muted)]">
              Transactions are submitted to QoreChain Diana Testnet and require
              wallet authorization.
            </p>
          </div>

          <aside className="space-y-5 lg:sticky lg:top-6 lg:self-start">
            <div className={panelClass}>
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-[var(--naro-muted)]">
                Bounty snapshot
              </p>
              <div className="mt-5">
                <p className="text-xs text-[var(--naro-muted)]">Total reward</p>
                <p className="mt-1 break-all text-2xl font-bold tracking-tight text-[var(--naro-text)]">
                  {rewardAmount || "0"}{" "}
                  <span className="text-sm font-semibold text-[#A99BFF]">
                    QOR
                  </span>
                </p>
              </div>
              <div className="my-5 border-t border-[var(--naro-border)]" />
              <div className="space-y-4 text-sm">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[var(--naro-muted)]">Category</span>
                  <span className="font-semibold text-[var(--naro-text)]">
                    {category || "Not selected"}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[var(--naro-muted)]">Winners</span>
                  <span className="font-semibold text-[var(--naro-text)]">
                    {winnerCount}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[var(--naro-muted)]">Distribution</span>
                  <span className="font-semibold text-[var(--naro-text)]">
                    {distribution === "equal" ? "Equal split" : "Custom"}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[var(--naro-muted)]">Network</span>
                  <span className="font-semibold text-[var(--naro-text)]">
                    Diana Testnet
                  </span>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-[var(--naro-border)] bg-[var(--naro-card)] p-5">
              <h3 className="text-sm font-bold text-[var(--naro-text)]">
                Before you publish
              </h3>
              <ul className="mt-4 space-y-3 text-xs leading-5 text-[var(--naro-muted)]">
                <li className="flex gap-2">
                  <span className="text-[#A99BFF]">✓</span>
                  Write a clear, measurable task description.
                </li>
                <li className="flex gap-2">
                  <span className="text-[#A99BFF]">✓</span>
                  Set a realistic submission deadline.
                </li>
                <li className="flex gap-2">
                  <span className="text-[#A99BFF]">✓</span>
                  Confirm every prize position receives a reward.
                </li>
                <li className="flex gap-2">
                  <span className="text-[#A99BFF]">✓</span>
                  Keep enough QOR available for the reward and network gas.
                </li>
              </ul>
            </div>
          </aside>
        </form>
      </div>
    </main>
  );
}
