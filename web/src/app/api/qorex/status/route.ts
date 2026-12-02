import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const QORE_REST = "https://api-testnet.qore.host";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const address = (searchParams.get("address") || "").trim();

  if (!/^qor1[a-z0-9]{20,100}$/.test(address)) {
    return NextResponse.json(
      { error: "A valid Diana QoreX address is required." },
      { status: 400 }
    );
  }

  try {
    const [keyResponse, windowResponse] = await Promise.all([
      fetch(`${QORE_REST}/qorechain/pqc/v1/account/${address}`, {
        cache: "no-store",
        signal: AbortSignal.timeout(10000),
      }),
      fetch(`${QORE_REST}/qorechain/pqc/v1/evm_window/${address}`, {
        cache: "no-store",
        signal: AbortSignal.timeout(10000),
      }),
    ]);

    if (!keyResponse.ok || !windowResponse.ok) {
      return NextResponse.json(
        { error: "Unable to read QoreChain security status right now." },
        { status: 502 }
      );
    }

    const [keyData, windowData] = await Promise.all([
      keyResponse.json(),
      windowResponse.json(),
    ]);

    const key = keyData?.account ?? {};
    const window = windowData ?? {};

    const pqcRegistered =
      keyData?.found === true &&
      key?.key_type === "hybrid" &&
      key?.algorithm_name === "dilithium5" &&
      key?.possession_proven === true;

    const remainingBlocks = Number(window?.remaining_blocks ?? 0);
    const remainingTxs = Number(window?.remaining_txs ?? 0);
    const remainingValue = BigInt(window?.remaining_value ?? "0");

    const windowLive =
      window?.found === true &&
      window?.live === true &&
      remainingBlocks > 0 &&
      remainingTxs > 0 &&
      remainingValue > 0n;

    return NextResponse.json(
      {
        address,
        pqc: {
          registered: pqcRegistered,
          algorithm: key?.algorithm_name ?? null,
          keyType: key?.key_type ?? null,
          possessionProven: key?.possession_proven === true,
        },
        evmWindow: {
          live: windowLive,
          remainingBlocks,
          remainingTransactions: remainingTxs,
          remainingValue: String(window?.remaining_value ?? "0"),
          maxTransactions: String(window?.max_txs ?? "0"),
          usedTransactions: String(window?.used_txs ?? "0"),
          expiryHeight: String(window?.expiry_height ?? "0"),
        },
        checkedAt: new Date().toISOString(),
      },
      {
        headers: {
          "Cache-Control": "no-store, max-age=0",
        },
      }
    );
  } catch (error) {
    console.error("QoreX status check failed:", error);
    return NextResponse.json(
      { error: "QoreChain security status could not be reached." },
      { status: 502 }
    );
  }
}
