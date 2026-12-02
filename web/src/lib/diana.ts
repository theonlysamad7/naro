import { defineChain } from "viem";
import bountyEscrowV2Abi from "./abi/bountyEscrowV2.json";

export const dianaTestnet = defineChain({
  id: 9800,
  name: "QoreChain Diana Testnet",
  nativeCurrency: {
    name: "QOR",
    symbol: "QOR",
    decimals: 18,
  },
  rpcUrls: {
    default: {
      http: ["https://evm-testnet.qore.host"],
    },
  },
  blockExplorers: {
    default: {
      name: "QoreChain Explorer",
      url: "https://explore.qore.network",
    },
  },
});

export const DIANA_ESCROW_ADDRESS =
  "0xf49757d704FF878A6aDAe22797Cc8D8DEFc4376C" as const;

export const DIANA_TREASURY_ADDRESS =
  "0x101019CD2e1747e0b29B864cD9DA1B4f48597F91" as const;

export const bountyEscrowV2AbiConfig = bountyEscrowV2Abi;

export const DIANA_SMART_ACCOUNT_FACTORY =
  "0xA79BeC430a1ad9570B67d3599Ce4511eB4002a3c" as const;

