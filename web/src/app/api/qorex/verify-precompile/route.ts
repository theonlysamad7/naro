import { NextResponse } from "next/server";
import {
  createPublicClient,
  http,
  encodeFunctionData,
  decodeFunctionResult,
} from "viem";
import {
  messagePqSignBytes,
  parseAddress,
} from "@qorechain/qoresign";
import { dianaTestnet } from "@/lib/diana";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CHAIN = "qorechain-diana";
const RPC = "https://evm-testnet.qore.host";
const KEY_STATUS = "0x0000000000000000000000000000000000000a02";
const PQC_VERIFY = "0x0000000000000000000000000000000000000a01";

const statusAbi = [{
  type: "function",
  name: "pqcKeyStatus",
  stateMutability: "view",
  inputs: [{ name: "account", type: "address" }],
  outputs: [
    { name: "registered", type: "bool" },
    { name: "algorithmId", type: "uint8" },
    { name: "pubkey", type: "bytes" },
    { name: "possessionProven", type: "bool" },
  ],
}] as const;

const verifyAbi = [{
  type: "function",
  name: "pqcVerify",
  stateMutability: "view",
  inputs: [
    { name: "pubkey", type: "bytes" },
    { name: "signature", type: "bytes" },
    { name: "message", type: "bytes" },
  ],
  outputs: [{ name: "valid", type: "bool" }],
}] as const;

type RawSignature = {
  signatureType?: string;
  pq?: {
    algorithmId?: number;
    signature?: string;
  };
};

const client = createPublicClient({
  chain: dianaTestnet,
  transport: http(RPC),
});

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const address = body?.address;
    const data = body?.data;
    const raw = body?.signature as RawSignature;

    if (
      typeof address !== "string" ||
      !/^qor1[a-z0-9]{20,100}$/.test(address)
    ) {
      return NextResponse.json({ error: "Invalid QoreX address." }, { status: 400 });
    }

    if (
      typeof data !== "string" ||
      data.length === 0 ||
      new TextEncoder().encode(data).length > 4096
    ) {
      return NextResponse.json({ error: "Invalid message." }, { status: 400 });
    }

    if (
      raw?.signatureType !== "ml-dsa-87-hybrid" ||
      raw.pq?.algorithmId !== 1 ||
      typeof raw.pq.signature !== "string"
    ) {
      return NextResponse.json({ error: "Invalid ML-DSA-87 signature." }, { status: 400 });
    }

    const evmAddress = parseAddress(address).hex as `0x${string}`;

    const [registered, algorithmId, publicKey, possessionProven] =
      await client.readContract({
        address: KEY_STATUS,
        abi: statusAbi,
        functionName: "pqcKeyStatus",
        args: [evmAddress],
      });

    if (!registered || algorithmId !== 1 || !possessionProven) {
      return NextResponse.json({
        valid: false,
        error: "The account's registered ML-DSA-87 key or proof of possession is missing.",
      }, { status: 400 });
    }

    if (publicKey.length !== 2 + 2592 * 2) {
      return NextResponse.json({
        valid: false,
        error: `Unexpected on-chain public key length: ${(publicKey.length - 2) / 2} bytes.`,
      }, { status: 502 });
    }

    const signatureBytes = Buffer.from(raw.pq.signature, "base64");

    if (signatureBytes.length !== 4627) {
      return NextResponse.json({
        valid: false,
        error: `Unexpected signature length: ${signatureBytes.length} bytes.`,
      }, { status: 400 });
    }

    const signedMessage = messagePqSignBytes(CHAIN, data);

    const callData = encodeFunctionData({
      abi: verifyAbi,
      functionName: "pqcVerify",
      args: [
        publicKey,
        `0x${signatureBytes.toString("hex")}`,
        `0x${Buffer.from(signedMessage).toString("hex")}`,
      ],
    });

    const response = await client.call({
      to: PQC_VERIFY,
      data: callData,
    });

    if (!response.data) {
      throw new Error("PQC Verify precompile returned empty data.");
    }

    const valid = decodeFunctionResult({
      abi: verifyAbi,
      functionName: "pqcVerify",
      data: response.data,
    });

    return NextResponse.json({
      valid,
      account: address,
      evmAddress,
      chainId: CHAIN,
      publicKeyBytes: (publicKey.length - 2) / 2,
      signatureBytes: signatureBytes.length,
      signedMessageBytes: signedMessage.length,
      verification: valid ? "ON-CHAIN PQC VERIFICATION PASSED" : "SIGNATURE REJECTED",
    });
  } catch (error) {
    console.error("PQC precompile test failed:", error);
    return NextResponse.json({
      valid: false,
      error: error instanceof Error ? error.message : "Unknown precompile error.",
    }, { status: 502 });
  }
}
