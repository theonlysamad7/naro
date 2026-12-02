import { createConfig, http } from "wagmi";
import { injected } from "wagmi/connectors/injected";
import type { EIP1193Provider } from "viem";
import type { QoreXEvm } from "./qorex-security";
import { dianaTestnet } from "./diana";

const qorexConnector = injected({
  shimDisconnect: false,
  target: {
    id: "qorex",
    name: "QoreX",
    provider: (window) => {
      const qorexWindow = window as Window & {
        qorex?: {
          evm?: QoreXEvm;
          ethereum?: QoreXEvm;
        };
      };

      const provider =
        qorexWindow.qorex?.evm ??
        qorexWindow.qorex?.ethereum;

      return provider as EIP1193Provider | undefined;
    },
  },
});

export const wagmiConfig = createConfig({
  ssr: true,
  chains: [dianaTestnet],
  connectors: [qorexConnector],
  transports: {
    [dianaTestnet.id]: http("https://evm-testnet.qore.host"),
  },
});

export { dianaTestnet } from "./diana";
