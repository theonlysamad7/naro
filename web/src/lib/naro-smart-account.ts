import {
  createPublicClient,
  createWalletClient,
  custom,
  http,
  getAddress,
  zeroAddress,
  toHex,
  type Address,
  type Abi,
} from "viem";

import { dianaTestnet } from "./diana";
import { DIANA_SMART_ACCOUNT_FACTORY } from "./diana";

import { discoverQoreXEvmProvider, requireQoreXAuthorization } from "./qorex-security";
import smartAccountArtifact from "./abi/naroSmartAccount.json";

const CHAIN = "qorechain-diana";
const RPC = "https://evm-testnet.qore.host";

const smartAccountAbi = smartAccountArtifact as Abi;
const factoryAbi = [
  {
    type: "function",
    name: "accountOf",
    stateMutability: "view",
    inputs: [{ name: "owner", type: "address" }],
    outputs: [{ name: "", type: "address" }],
  },
  {
    type: "function",
    name: "createAccount",
    stateMutability: "nonpayable",
    inputs: [{ name: "owner_", type: "address" }],
    outputs: [{ name: "account", type: "address" }],
  },
] as const;

export enum NaroOperation {
  CreateBounty,
  SubmitWork,
  ExtendReviewPeriod,
  ShortlistSubmission,
  RejectSubmission,
  AssignPrizePosition,
  RemovePrizeAssignment,
  FinalizeWinners,
  PayoutWinners,
  ClaimRefund,
  WithdrawToOwner,
}

export type NaroAction = {
  operation: NaroOperation;
  bountyId: bigint;
  value1: bigint;
  value2: bigint;
  bountyDeadline: bigint;
  initialReviewPeriod: bigint;
  prizeAmounts: bigint[];
  metadataHash: `0x${string}`;
  rejectionReasonHash: `0x${string}`;
  contentHash: `0x${string}`;
};

type HybridSignature = {
  signatureType: string;
  classical?: {
    keyType?: string;
    publicKey?: string;
    signature?: string;
  };
  pq?: {
    algorithmId?: number;
    signature?: string;
  };
};

const emptyHash = `0x${"0".repeat(64)}` as const;

export function createNaroAction(
  operation: NaroOperation,
  values: Partial<NaroAction> = {},
): NaroAction {
  return {
    operation,
    bountyId: 0n,
    value1: 0n,
    value2: 0n,
    bountyDeadline: 0n,
    initialReviewPeriod: 0n,
    prizeAmounts: [],
    metadataHash: emptyHash,
    rejectionReasonHash: emptyHash,
    contentHash: emptyHash,
    ...values,
  };
}

async function postVerification(
  endpoint: string,
  address: string,
  data: string,
  signature: HybridSignature,
) {
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ address, data, signature }),
  });

  const result = await response.json();

  if (!response.ok || result.valid !== true) {
    throw new Error(
      result.error || result.verification || "QoreX signature verification failed.",
    );
  }

  return result;
}

async function getOrCreateSmartAccount(
  owner: Address,
  walletClient: ReturnType<typeof createWalletClient>,
  publicClient: ReturnType<typeof createPublicClient>,
): Promise<Address> {
  const existing = await publicClient.readContract({
    address: DIANA_SMART_ACCOUNT_FACTORY,
    abi: factoryAbi,
    functionName: "accountOf",
    args: [owner],
  });

  if (existing !== zeroAddress) {
    return getAddress(existing);
  }

  const predicted = await publicClient.readContract({
    address: DIANA_SMART_ACCOUNT_FACTORY,
    abi: [
      {
        type: "function",
        name: "getAddress",
        stateMutability: "view",
        inputs: [{ name: "owner", type: "address" }],
        outputs: [{ name: "", type: "address" }],
      },
    ],
    functionName: "getAddress",
    args: [owner],
  });

  const hash = await walletClient.writeContract({
    account: owner,
    address: DIANA_SMART_ACCOUNT_FACTORY,
    chain: dianaTestnet,
    abi: factoryAbi,
    functionName: "createAccount",
    args: [owner],
  });

  const receipt = await publicClient.waitForTransactionReceipt({ hash });

  if (receipt.status !== "success") {
    throw new Error("Smart-account creation transaction failed.");
  }

  const created = await publicClient.readContract({
    address: DIANA_SMART_ACCOUNT_FACTORY,
    abi: factoryAbi,
    functionName: "accountOf",
    args: [owner],
  });

  if (created === zeroAddress || created.toLowerCase() !== predicted.toLowerCase()) {
    throw new Error("Smart-account deployment could not be verified.");
  }

  return getAddress(created);
}


export async function getNaroSmartAccountAddress(owner: Address): Promise<Address> {
  const publicClient = createPublicClient({
    chain: dianaTestnet,
    transport: http(RPC),
  });

  const existing = await publicClient.readContract({
    address: DIANA_SMART_ACCOUNT_FACTORY,
    abi: factoryAbi,
    functionName: "accountOf",
    args: [getAddress(owner)],
  });

  if (existing !== zeroAddress) return getAddress(existing);

  const predicted = await publicClient.readContract({
    address: DIANA_SMART_ACCOUNT_FACTORY,
    abi: [{
      type: "function",
      name: "getAddress",
      stateMutability: "view",
      inputs: [{ name: "owner", type: "address" }],
      outputs: [{ name: "", type: "address" }],
    }],
    functionName: "getAddress",
    args: [getAddress(owner)],
  });

  return getAddress(predicted);
}

export async function createNaroSmartAccount(
  onStatus?: (message: string) => void,
): Promise<Address> {
  const native = window.qorex?.native;

  if (!native?.signArbitrary) {
    throw new Error("QoreX native access is unavailable. Open Naro in QoreX.");
  }

  onStatus?.("Connecting to QoreX native account…");
  await native.enable(CHAIN);

  const key = await native.getKey(CHAIN);
  const nativeAddress = key.bech32Address;

  if (!nativeAddress?.startsWith("qor1")) {
    throw new Error("A valid QoreX Diana account was not detected.");
  }

  const discovery = await discoverQoreXEvmProvider();
  if (!discovery) {
    throw new Error("QoreX EVM provider was not detected.");
  }

  const accountsResult = await discovery.provider.request({
    method: "eth_accounts",
  });

  const accounts = accountsResult as string[];
  const owner = accounts?.[0];

  if (!owner || !/^0x[a-fA-F0-9]{40}$/.test(owner)) {
    throw new Error("Connect your QoreX EVM account first.");
  }

  const ownerAddress = getAddress(owner);

  onStatus?.("Checking QoreX ML-DSA-87 authorization…");
  await requireQoreXAuthorization(ownerAddress);

  const publicClient = createPublicClient({
    chain: dianaTestnet,
    transport: http(RPC),
  });

  const walletClient = createWalletClient({
    account: ownerAddress,
    chain: dianaTestnet,
    transport: custom(discovery.provider as never),
  });

  onStatus?.("Creating or checking your Naro Smart Account…");
  const account = await getOrCreateSmartAccount(
    ownerAddress,
    walletClient,
    publicClient,
  );

  const code = await publicClient.getCode({ address: account });
  if (!code || code === "0x") {
    throw new Error("Smart-account deployment could not be verified.");
  }

  onStatus?.("Naro Smart Account is ready.");
  return account;
}

export async function executeNaroActions({
  actions,
  summary,
  fundingAmount,
  onStatus,
}: {
  actions: NaroAction[];
  summary: string;
  fundingAmount?: bigint;
  onStatus?: (message: string) => void;
}): Promise<{
  hash: `0x${string}`;
  account: Address;
  receipt: unknown;
}> {
  if (!actions.length || actions.length > 20) {
    throw new Error("A transaction must contain between 1 and 20 actions.");
  }

  if (!summary.trim() || new TextEncoder().encode(summary).length > 160) {
    throw new Error("Authorization summary must be between 1 and 160 bytes.");
  }

  const native = window.qorex?.native;

  if (!native?.signArbitrary) {
    throw new Error("QoreX native signing is unavailable. Open Naro in QoreX.");
  }

  await native.enable(CHAIN);

  const key = await native.getKey(CHAIN);
  const nativeAddress = key.bech32Address;

  if (!nativeAddress?.startsWith("qor1")) {
    throw new Error("A valid QoreX Diana account was not detected.");
  }

  const discovery = await discoverQoreXEvmProvider();

  if (!discovery) {
    throw new Error("QoreX EVM provider was not detected.");
  }

  const accountsResult = await discovery.provider.request({
    method: "eth_accounts",
  });

  const accounts = accountsResult as string[];
  const owner = accounts?.[0];

  if (!owner || !/^0x[a-fA-F0-9]{40}$/.test(owner)) {
    throw new Error("Connect your QoreX EVM account first.");
  }

  const ownerAddress = getAddress(owner);

  await requireQoreXAuthorization(ownerAddress);

  const publicClient = createPublicClient({
    chain: dianaTestnet,
    transport: http(RPC),
  });

  const walletClient = createWalletClient({
    account: ownerAddress,
    chain: dianaTestnet,
    transport: custom(discovery.provider as never),
  });

  const account = await getOrCreateSmartAccount(
    ownerAddress,
    walletClient,
    publicClient,
  );


  const code = await publicClient.getCode({ address: account });

  if (!code || code === "0x") {
    throw new Error("Smart account has no deployed contract code.");
  }

  onStatus?.("Preparing your QoreX ML-DSA-87 authorization…");
  const validUntil = BigInt(Math.floor(Date.now() / 1000) + 600);

  const data = await publicClient.readContract({
    address: account,
    abi: smartAccountAbi,
    functionName: "textFor",
    args: [actions, summary, validUntil],
  } as never) as string;

  const raw = await native.signArbitrary(
    CHAIN,
    nativeAddress,
    data,
  ) as HybridSignature;

  if (
    raw?.signatureType !== "ml-dsa-87-hybrid" ||
    raw.pq?.algorithmId !== 1 ||
    typeof raw.pq.signature !== "string" ||
    typeof raw.classical?.signature !== "string"
  ) {
    throw new Error("QoreX returned an incomplete hybrid signature.");
  }

  const independent = await postVerification(
    "/api/qorex/verify-message",
    nativeAddress,
    data,
    raw,
  );

  if (independent.possessionProven !== true) {
    throw new Error("QoreX key possession verification failed.");
  }

  const precompile = await postVerification(
    "/api/qorex/verify-precompile",
    nativeAddress,
    data,
    raw,
  );

  if (precompile.signatureBytes !== 4627) {
    throw new Error("Unexpected ML-DSA-87 signature length.");
  }

  const signatureBytes = Uint8Array.from(
    atob(raw.pq.signature),
    (character) => character.charCodeAt(0),
  );

  if (signatureBytes.length !== 4627) {
    throw new Error("Invalid ML-DSA-87 signature byte length.");
  }

  onStatus?.("Submitting your PQC-authorized smart-account transaction…");
  const hash = await walletClient.writeContract({
    account: ownerAddress,
    chain: dianaTestnet,
    value: fundingAmount ?? 0n,
    address: account,
    abi: smartAccountAbi,
    functionName: "execute",
    args: [actions, summary, validUntil, toHex(signatureBytes)],
  } as never);

  const receipt = await publicClient.waitForTransactionReceipt({ hash });

  if (receipt.status !== "success") {
    throw new Error(`Smart-account transaction failed: ${hash}`);
  }

  return { hash, account, receipt };
}
