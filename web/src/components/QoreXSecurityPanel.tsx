"use client";

import { useState } from "react";
import { useAccount } from "wagmi";
import { discoverQoreXEvmProvider } from "../lib/qorex-security";

type SecurityStatus = {
  pqc: {
    registered: boolean;
    algorithm: string | null;
    possessionProven: boolean;
  };
  evmWindow: {
    live: boolean;
    remainingBlocks: number;
    remainingTransactions: number;
  };
};

function StatusLine({
  label,
  value,
  good,
}: {
  label: string;
  value: string;
  good: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-3 py-2">
      <span className="text-sm text-[var(--muted)]">{label}</span>
      <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-semibold text-[var(--foreground)]">
        <span
          className={`h-1.5 w-1.5 rounded-full ${
            good ? "bg-indigo-500" : "bg-amber-500"
          }`}
        />
        {value}
      </span>
    </div>
  );
}

export default function QoreXSecurityPanel() {
  const { address: evmWalletAddress, chainId } = useAccount();

  const [open, setOpen] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [qorexAddress, setQorexAddress] = useState("");
  const [qorexEvmAddress, setQorexEvmAddress] = useState("");
  const [providerSource, setProviderSource] = useState("");
  const [status, setStatus] = useState<SecurityStatus | null>(null);
  const [error, setError] = useState("");

  const accountMatches =
    Boolean(qorexEvmAddress && evmWalletAddress) &&
    qorexEvmAddress.toLowerCase() === evmWalletAddress!.toLowerCase();

  async function checkStatus(address: string) {
    const response = await fetch(
      `/api/qorex/status?address=${encodeURIComponent(address)}`,
      { cache: "no-store" }
    );

    const data = await response.json();

    if (!response.ok) {
      throw new Error(
        data.error || "Unable to check QoreChain security."
      );
    }

    setStatus(data);
  }

  async function readConnectedEvmAccount() {
    const discovery = await discoverQoreXEvmProvider();

    if (!discovery) {
      setQorexEvmAddress("");
      setProviderSource("");
      return;
    }

    const accounts = (await discovery.provider.request({
      method: "eth_accounts",
    })) as string[];

    const account = accounts?.[0];

    if (!account || !/^0x[a-fA-F0-9]{40}$/.test(account)) {
      setQorexEvmAddress("");
      setProviderSource(discovery.source);
      return;
    }

    setQorexEvmAddress(account);
    setProviderSource(discovery.source);
  }

  async function enablePqcSecurity() {
    setConnecting(true);
    setError("");

    try {
      const native = window.qorex?.native;

      if (!native) {
        throw new Error(
          "QoreX native provider was not detected. Open Naro in the QoreX app browser or a supported extension environment."
        );
      }

      await native.enable("qorechain-diana");

      const key = await native.getKey("qorechain-diana");
      const nativeAddress = key?.bech32Address;

      if (!nativeAddress?.startsWith("qor1")) {
        throw new Error("QoreX did not return a valid Diana account.");
      }

      setQorexAddress(nativeAddress);

      // Read the EVM account already connected through the main wallet button.
      // Do not call eth_requestAccounts here.
      await readConnectedEvmAccount();
      await checkStatus(nativeAddress);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "QoreX security setup failed."
      );
    } finally {
      setConnecting(false);
    }
  }

  async function refreshStatus() {
    if (!qorexAddress) return;

    setError("");

    try {
      await readConnectedEvmAccount();
      await checkStatus(qorexAddress);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Status refresh failed."
      );
    }
  }

  const pqcVerified =
    Boolean(status?.pqc.registered && status.pqc.possessionProven);

  const evmActive = Boolean(status?.evmWindow.live);

  return (
    <div className="fixed bottom-4 right-4 z-[10000] w-[min(380px,calc(100vw-2rem))]">
      <div className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-2xl shadow-black/15 backdrop-blur-xl">
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          className="flex w-full items-center justify-between gap-3 p-4 text-left transition hover:bg-[var(--surface-hover)]"
        >
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-xl font-semibold text-[var(--accent)]">
              ◈
            </span>

            <div className="min-w-0">
              <p className="text-sm font-bold text-[var(--foreground)]">
                QoreX security
              </p>
              <p className="mt-0.5 truncate text-xs text-[var(--muted)]">
                {qorexAddress
                  ? "Native PQC account detected"
                  : "PQC security not enabled"}
              </p>
            </div>
          </div>

          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border)] text-lg text-[var(--muted)]">
            {open ? "−" : "+"}
          </span>
        </button>

        {open && (
          <div className="max-h-[min(75vh,620px)] space-y-4 overflow-y-auto border-t border-[var(--border)] p-4">
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-hover)] p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
                  Security environment
                </span>
                <span className="rounded-full bg-[var(--accent-soft)] px-2 py-1 text-[10px] font-bold text-[var(--accent)]">
                  DIANA TESTNET
                </span>
              </div>
              <p className="mt-2 text-xs leading-5 text-[var(--muted)]">
                QoreX native authorization and EVM access-window verification.
              </p>
            </div>

            {!qorexAddress ? (
              <div>
                <div className="mb-3">
                  <h3 className="text-sm font-bold text-[var(--foreground)]">
                    Enable PQC security
                  </h3>
                  <p className="mt-1 text-xs leading-5 text-[var(--muted)]">
                    Connect your QoreX native Diana account to check its post-quantum registration.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={enablePqcSecurity}
                  disabled={connecting}
                  className="w-full rounded-xl bg-[var(--accent)] px-4 py-3 text-sm font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {connecting
                    ? "Checking QoreX security..."
                    : "Enable PQC security"}
                </button>
              </div>
            ) : (
              <>
                <div className="space-y-3">
                  <div className="rounded-xl border border-[var(--border)] p-3">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                      QoreX native account
                    </p>
                    <p className="mt-2 break-all font-mono text-xs leading-5 text-[var(--foreground)]">
                      {qorexAddress}
                    </p>
                  </div>

                  <div className="rounded-xl border border-[var(--border)] p-3">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                      Connected EVM wallet
                    </p>
                    <p className="mt-2 break-all font-mono text-xs leading-5 text-[var(--foreground)]">
                      {evmWalletAddress ||
                        "Connect QoreX using the main wallet button"}
                    </p>
                    {providerSource && (
                      <p className="mt-2 text-[11px] text-[var(--muted)]">
                        Provider: {providerSource}
                      </p>
                    )}
                  </div>
                </div>

                <div className="rounded-xl border border-[var(--border)] px-3">
                  <div className="border-b border-[var(--border)]">
                    <StatusLine
                      label="PQC registration"
                      value={pqcVerified ? "Verified" : "Not verified"}
                      good={pqcVerified}
                    />
                  </div>

                  <div className="border-b border-[var(--border)]">
                    <StatusLine
                      label="EVM authorization"
                      value={evmActive ? "Active" : "Inactive"}
                      good={evmActive}
                    />
                  </div>

                  <div className="border-b border-[var(--border)]">
                    <StatusLine
                      label="Wallet match"
                      value={
                        !evmWalletAddress
                          ? "Connect QoreX"
                          : !qorexEvmAddress
                            ? "EVM unavailable"
                            : accountMatches
                              ? "Matched"
                              : "Mismatch"
                      }
                      good={accountMatches}
                    />
                  </div>

                  <StatusLine
                    label="EVM network"
                    value={chainId === 9800 ? "Diana" : "Not on Diana"}
                    good={chainId === 9800}
                  />
                </div>

                {status?.evmWindow.live && (
                  <div className="rounded-xl border border-indigo-300/30 bg-[var(--accent-soft)] p-3">
                    <p className="text-xs font-semibold text-[var(--accent)]">
                      EVM access window active
                    </p>
                    <div className="mt-3 grid grid-cols-2 gap-3">
                      <div>
                        <p className="text-xl font-bold tabular-nums text-[var(--foreground)]">
                          {status.evmWindow.remainingTransactions}
                        </p>
                        <p className="text-[11px] text-[var(--muted)]">
                          Transactions remaining
                        </p>
                      </div>
                      <div>
                        <p className="text-xl font-bold tabular-nums text-[var(--foreground)]">
                          {status.evmWindow.remainingBlocks}
                        </p>
                        <p className="text-[11px] text-[var(--muted)]">
                          Blocks remaining
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                {!status?.evmWindow.live && (
                  <div className="rounded-xl border border-amber-300/40 bg-amber-50 p-3 dark:border-amber-400/20 dark:bg-amber-400/5">
                    <p className="text-xs font-semibold text-amber-800 dark:text-amber-200">
                      EVM access window inactive
                    </p>
                    <p className="mt-1 text-xs leading-5 text-amber-800/90 dark:text-amber-200/80">
                      Open the EVM access window in QoreX: Settings → Security → EVM access window. Then refresh this status.
                    </p>
                  </div>
                )}

                <button
                  type="button"
                  onClick={refreshStatus}
                  className="w-full rounded-xl border border-[var(--border)] px-4 py-2.5 text-sm font-semibold text-[var(--foreground)] transition hover:bg-[var(--surface-hover)]"
                >
                  Refresh security status
                </button>
              </>
            )}

            {error && (
              <div className="rounded-xl border border-rose-300/40 bg-rose-50 p-3 dark:border-rose-400/20 dark:bg-rose-400/5">
                <p className="break-words text-xs leading-5 text-rose-700 dark:text-rose-300">
                  {error}
                </p>
              </div>
            )}

            <div className="border-t border-[var(--border)] pt-3">
              <p className="text-[11px] leading-5 text-[var(--muted)]">
                Protected actions require a verified QoreX account, matching EVM wallet, and active Diana authorization window.
              </p>
              {status?.pqc.algorithm && (
                <p className="mt-2 text-[10px] font-medium text-[var(--muted)]">
                  Registered algorithm: {status.pqc.algorithm}
                </p>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
