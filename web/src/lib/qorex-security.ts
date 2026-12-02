import type { Address } from "viem";

const DIANA_CHAIN_ID = "qorechain-diana";
const QOREX_RDNS = "network.qore.qorex";

export type QoreXNative = {
  enable: (chainId: string) => Promise<void>;
  getKey: (chainId: string) => Promise<{ bech32Address?: string }>;
  capabilities?: string[];
  signArbitrary?: (
    chainId: string,
    signer: string,
    data: string
  ) => Promise<unknown>;
  verifyArbitrary?: (
    chainId: string,
    signer: string,
    data: string,
    signature: unknown
  ) => Promise<boolean>;
};

export type QoreXEvm = {
  request: (args: {
    method: string;
    params?: unknown[];
  }) => Promise<unknown>;
};

type EIP6963Detail = {
  info?: {
    rdns?: string;
    name?: string;
  };
  provider?: QoreXEvm;
};

declare global {
  interface Window {
    qorex?: {
      native?: QoreXNative;
      evm?: QoreXEvm;
      ethereum?: QoreXEvm;
    };
  }
}

export type QoreXEvmDiscovery = {
  provider: QoreXEvm;
  source: "qorex.evm" | "eip6963" | "qorex.ethereum";
};

export async function discoverQoreXEvmProvider(
  timeoutMs = 800
): Promise<QoreXEvmDiscovery | null> {
  if (typeof window === "undefined") return null;

  if (window.qorex?.evm) {
    return {
      provider: window.qorex.evm,
      source: "qorex.evm",
    };
  }

  if (window.qorex?.ethereum) {
    return {
      provider: window.qorex.ethereum,
      source: "qorex.ethereum",
    };
  }

  return new Promise((resolve) => {
    let settled = false;

    const finish = (result: QoreXEvmDiscovery | null) => {
      if (settled) return;
      settled = true;
      window.removeEventListener(
        "eip6963:announceProvider",
        onAnnouncement
      );
      window.clearTimeout(timer);
      resolve(result);
    };

    const onAnnouncement = (event: Event) => {
      const detail = (event as CustomEvent<EIP6963Detail>).detail;

      if (
        detail?.info?.rdns === QOREX_RDNS &&
        detail.provider
      ) {
        finish({
          provider: detail.provider,
          source: "eip6963",
        });
      }
    };

    window.addEventListener(
      "eip6963:announceProvider",
      onAnnouncement
    );

    const timer = window.setTimeout(
      () => finish(null),
      timeoutMs
    );

    window.dispatchEvent(
      new Event("eip6963:requestProvider")
    );
  });
}

type QoreXStatus = {
  error?: string;
  pqc?: {
    registered: boolean;
    possessionProven: boolean;
  };
  evmWindow?: {
    live: boolean;
    remainingBlocks: number;
    remainingTransactions: number;
  };
};

export async function requireQoreXAuthorization(
  evmAddress: Address
): Promise<void> {
  if (typeof window === "undefined") {
    throw new Error("QoreX security checks must run in your browser.");
  }

  const native = window.qorex?.native;

  if (!native) {
    throw new Error(
      "QoreX native security provider was not detected. Open Naro in the QoreX app browser or a supported browser with the QoreX extension enabled."
    );
  }

  await native.enable(DIANA_CHAIN_ID);

  const key = await native.getKey(DIANA_CHAIN_ID);
  const nativeAddress = key?.bech32Address;

  if (!nativeAddress || !nativeAddress.startsWith("qor1")) {
    throw new Error("A valid QoreX Diana account was not detected.");
  }

  const discovery = await discoverQoreXEvmProvider();

  if (!discovery) {
    throw new Error(
      "QoreX EVM provider was not detected. Connect QoreX through its app browser or enable its browser extension."
    );
  }

  const [accountsResult, chainResult] = await Promise.all([
    discovery.provider.request({ method: "eth_accounts" }),
    discovery.provider.request({ method: "eth_chainId" }),
  ]);

  const accounts = accountsResult as string[];
  const qorexEvmAddress = accounts?.[0];

  if (
    typeof qorexEvmAddress !== "string" ||
    !/^0x[a-fA-F0-9]{40}$/.test(qorexEvmAddress)
  ) {
    throw new Error(
      "Connect the matching Ethereum account in QoreX."
    );
  }

  if (qorexEvmAddress.toLowerCase() !== evmAddress.toLowerCase()) {
    throw new Error(
      "Your QoreX account and EVM wallet do not match. Connect the same account in both wallets."
    );
  }

  if (String(chainResult).toLowerCase() !== "0x2648") {
    throw new Error("The QoreX EVM account must be on Diana Testnet.");
  }

  const response = await fetch(
    `/api/qorex/status?address=${encodeURIComponent(nativeAddress)}`,
    { cache: "no-store" }
  );

  const status = (await response.json()) as QoreXStatus;

  if (!response.ok) {
    throw new Error(
      status.error || "Unable to verify QoreChain security."
    );
  }

  if (
    !status.pqc?.registered ||
    !status.pqc.possessionProven
  ) {
    throw new Error(
      "Your QoreX account does not have a verified hybrid PQC key."
    );
  }

  if (
    !status.evmWindow?.live ||
    status.evmWindow.remainingBlocks <= 0 ||
    status.evmWindow.remainingTransactions <= 0
  ) {
    throw new Error(
      "Your QoreX EVM authorization window is inactive or exhausted. Open it in QoreX under Settings → Security → EVM access window, then try again."
    );
  }
}
