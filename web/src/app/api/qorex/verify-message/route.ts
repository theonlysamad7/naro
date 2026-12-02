import { NextResponse } from "next/server";
import type { MessageSignature } from "@qorechain/qoresign";
import { verifyMessageWithChain } from "@qorechain/qoresign/network";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CHAIN = "qorechain-diana";
const REST = "https://api-testnet.qore.host";

export async function POST(request: Request) {
  try {
    const body = await request.json();

    const address = body?.address;
    const data = body?.data;
    const raw = body?.signature;

    if (
      typeof address !== "string" ||
      !/^qor1[a-z0-9]{20,100}$/.test(address)
    ) {
      return NextResponse.json(
        { error: "Invalid QoreChain address." },
        { status: 400 }
      );
    }

    if (
      typeof data !== "string" ||
      data.length < 1 ||
      new TextEncoder().encode(data).length > 4096
    ) {
      return NextResponse.json(
        { error: "Invalid message or message exceeds 4096 bytes." },
        { status: 400 }
      );
    }

    if (
      raw?.signatureType !== "ml-dsa-87-hybrid" ||
      !["eth_secp256k1", "secp256k1"].includes(raw?.classical?.keyType) ||
      typeof raw?.classical?.publicKey !== "string" ||
      typeof raw?.classical?.signature !== "string" ||
      raw?.pq?.algorithmId !== 1 ||
      typeof raw?.pq?.signature !== "string"
    ) {
      return NextResponse.json(
        { error: "Incomplete or unsupported hybrid signature." },
        { status: 400 }
      );
    }

    const signature: MessageSignature = {
      signatureType: "ml-dsa-87-hybrid",
      classical: {
        keyType: raw.classical.keyType,
        publicKey: raw.classical.publicKey,
        signature: raw.classical.signature,
      },
      pq: {
        algorithmId: 1,
        signature: raw.pq.signature,
      },
    };

    const verification = await verifyMessageWithChain({
      rest: REST,
      chainId: CHAIN,
      signer: address,
      data,
      signature,
      requirePq: true,
    });

    return NextResponse.json({
      valid: true,
      possessionProven: verification.possessionProven,
      chainId: CHAIN,
      address,
    });
  } catch (error) {
    console.error("QoreX message verification failed:", error);

    return NextResponse.json(
      {
        valid: false,
        error:
          error instanceof Error
            ? error.message
            : "Unknown verification error.",
      },
      { status: 502 }
    );
  }
}
