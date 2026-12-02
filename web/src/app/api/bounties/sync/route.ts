import { NextResponse } from "next/server";
import {
  createPublicClient,
  http,
  isAddress,
  isHex,
  keccak256,
  parseEventLogs,
  parseUnits,
  toBytes,
  type Address,
  type Hex,
} from "viem";
import {
  dianaTestnet,
  DIANA_ESCROW_ADDRESS,
  DIANA_SMART_ACCOUNT_FACTORY,
  bountyEscrowV2AbiConfig,
} from "../../../../lib/diana";
import { supabaseAdmin } from "../../../../lib/supabase-admin";

export const runtime = "nodejs";

const publicClient = createPublicClient({
  chain: dianaTestnet,
  transport: http("https://evm-testnet.qore.host"),
});

const REVIEW_PERIOD = 7n * 24n * 60n * 60n;

const smartAccountFactoryAbi = [{
  type: "function",
  name: "accountOf",
  stateMutability: "view",
  inputs: [{ name: "owner", type: "address" }],
  outputs: [{ name: "", type: "address" }],
}] as const;

export async function POST(request: Request) {
  try {
    const body = await request.json();

    const creationHash = String(body.creationHash ?? "");
    const bountyId = String(body.bountyId ?? "").trim();
    const creator = String(body.creator ?? "");
    const owner = String(body.owner ?? "");
    const title = String(body.title ?? "").trim();
    const category = String(body.category ?? "").trim();
    const rewardAmount = String(body.rewardAmount ?? "").trim();
    const deadline = String(body.deadline ?? "").trim();
    const deadlineSeconds = Number(body.deadlineSeconds);
    const description = String(body.description ?? "").trim();
    const requirements = String(body.requirements ?? "").trim();
    const winnerCount = Number(body.winnerCount);
    const distribution = String(body.distribution ?? "equal");
    const percentages: number[] = Array.isArray(body.percentages)
      ? body.percentages.map(Number)
      : [];
    const prizeAmounts: string[] = Array.isArray(body.prizeAmounts)
      ? body.prizeAmounts.map(String)
      : [];
    const metadataJson = String(body.metadataJson ?? "");

    if (
      !isHex(creationHash) ||
      !/^0x[a-fA-F0-9]{64}$/.test(creationHash) ||
      !/^\d+$/.test(bountyId) ||
      !isAddress(creator) ||
      !isAddress(owner) ||
      !title ||
      !category ||
      !description ||
      !rewardAmount ||
      !deadline ||
      !Number.isSafeInteger(deadlineSeconds) ||
      deadlineSeconds <= 0 ||
      !Number.isInteger(winnerCount) ||
      winnerCount < 1 ||
      winnerCount > 100 ||
      !["equal", "custom"].includes(distribution) ||
      prizeAmounts.length !== winnerCount ||
      !metadataJson
    ) {
      return NextResponse.json(
        { error: "Invalid bounty details." },
        { status: 400 }
      );
    }

    if (
      distribution === "custom" &&
      (
        percentages.length !== winnerCount ||
        percentages.some(
          (value) =>
            !Number.isInteger(value) || value < 1 || value > 100
        ) ||
        percentages.reduce((sum, value) => sum + value, 0) !== 100
      )
    ) {
      return NextResponse.json(
        { error: "Invalid reward distribution." },
        { status: 400 }
      );
    }

    if (distribution === "equal" && percentages.length !== 0) {
      return NextResponse.json(
        { error: "Equal distribution must not include custom percentages." },
        { status: 400 }
      );
    }

    if (!/^\d+(\.\d{1,18})?$/.test(rewardAmount)) {
      return NextResponse.json(
        { error: "Invalid QOR reward." },
        { status: 400 }
      );
    }

    const reward = parseUnits(rewardAmount, 18);
    const submittedPrizeAmounts = prizeAmounts.map((amount) => {
      if (!/^\d+$/.test(amount)) {
        throw new Error("Invalid prize amount.");
      }
      return BigInt(amount);
    });

    if (
      submittedPrizeAmounts.some((amount) => amount <= 0n) ||
      submittedPrizeAmounts.reduce((sum, amount) => sum + amount, 0n) !== reward
    ) {
      return NextResponse.json(
        { error: "Prize amounts do not add up to the total reward." },
        { status: 400 }
      );
    }

    const metadata = JSON.parse(metadataJson);

    if (
      metadata.title !== title ||
      metadata.category !== category ||
      metadata.description !== description ||
      metadata.requirements !== requirements ||
      metadata.rewardAmount !== rewardAmount ||
      metadata.deadline !== deadline ||
      metadata.deadlineSeconds !== deadlineSeconds ||
      metadata.winnerCount !== winnerCount ||
      metadata.distribution !== distribution ||
      JSON.stringify(metadata.percentages) !== JSON.stringify(
        distribution === "custom" ? percentages : []
      )
    ) {
      return NextResponse.json(
        { error: "Metadata does not match the submitted bounty details." },
        { status: 400 }
      );
    }

    const expectedMetadataHash = keccak256(toBytes(metadataJson));

    const transaction = await publicClient.getTransaction({
      hash: creationHash as `0x${string}`,
    });

    if (
      !transaction.to ||
      transaction.to.toLowerCase() !== creator.toLowerCase() ||
      transaction.from.toLowerCase() !== owner.toLowerCase()
    ) {
      return NextResponse.json(
        { error: "Transaction owner or Naro Smart Account does not match." },
        { status: 400 }
      );
    }

    const registeredAccount = await publicClient.readContract({
      address: DIANA_SMART_ACCOUNT_FACTORY,
      abi: smartAccountFactoryAbi,
      functionName: "accountOf",
      args: [owner as Address],
    });

    if (registeredAccount.toLowerCase() !== creator.toLowerCase()) {
      return NextResponse.json(
        { error: "The submitted Smart Account is not registered to this owner." },
        { status: 400 }
      );
    }

    const receipt = await publicClient.getTransactionReceipt({
      hash: creationHash as `0x${string}`,
    });

    if (receipt.status !== "success") {
      return NextResponse.json(
        { error: "The bounty transaction did not succeed." },
        { status: 400 }
      );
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
      (event) =>
        event.address.toLowerCase() === DIANA_ESCROW_ADDRESS.toLowerCase() &&
        event.args.creator?.toLowerCase() === creator.toLowerCase() &&
        event.args.bountyId?.toString() === bountyId
    );

    if (
      !createdEvent ||
      createdEvent.args.reward !== reward ||
      createdEvent.args.deadline !== BigInt(deadlineSeconds) ||
      createdEvent.args.reviewEndsAt !==
        BigInt(deadlineSeconds) + REVIEW_PERIOD ||
      createdEvent.args.winnerCount !== BigInt(winnerCount) ||
      createdEvent.args.metadataHash.toLowerCase() !==
        expectedMetadataHash.toLowerCase()
    ) {
      return NextResponse.json(
        { error: "Could not verify the V2 bounty creation event." },
        { status: 400 }
      );
    }

    const bounty = {
      id: bountyId,
      category,
      tag: "Open",
      title,
      description,
      reward: `${rewardAmount} QOR`,
      winners: winnerCount,
      distribution,
      percentages: distribution === "custom" ? percentages : [],
      time_label: deadline,
      deadline,
      submissions: "0 submissions",
      creator,
      requirements,
      creation_tx_hash: creationHash,
      status: "Open",
    };

    const { error } = await supabaseAdmin
      .from("bounties")
      .upsert(bounty, { onConflict: "id" });

    if (error) {
      console.error("Supabase bounty sync failed:", error.message);
      return NextResponse.json(
        {
          error:
            "The transaction is confirmed, but the bounty could not be saved to the marketplace.",
          details: process.env.NODE_ENV !== "production" ? error.message : undefined,
        },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      bountyId,
    });
  } catch (error) {
    console.error("Diana V2 bounty verification and sync failed:", error);

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Unable to verify or save the bounty.",
      },
      { status: 500 }
    );
  }
}
