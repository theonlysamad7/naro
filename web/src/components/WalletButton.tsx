"use client";

import { useEffect, useRef, useState } from "react";
import {
  useAccount,
  useConnect,
  useDisconnect,
  useSwitchChain,
} from "wagmi";
import { dianaTestnet } from "../lib/wagmi";

function shortenAddress(address: string) {
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

function WalletIcon({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H19a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H6.5A2.5 2.5 0 0 1 4 16.5v-9Z" />
      <path d="M4 8h14.5A1.5 1.5 0 0 1 20 9.5v5A1.5 1.5 0 0 1 18.5 16H16a2.5 2.5 0 0 1 0-5h4" />
      <circle cx="16" cy="13.5" r=".5" fill="currentColor" />
    </svg>
  );
}

function CopyIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="8" y="8" width="12" height="12" rx="2" />
      <path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3" />
    </svg>
  );
}

function ExternalLinkIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14 4h6v6" />
      <path d="M20 4 11 13" />
      <path d="M18 13v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h5" />
    </svg>
  );
}

function DisconnectIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M10 17l5-5-5-5" />
      <path d="M15 12H3" />
      <path d="M12 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6" />
    </svg>
  );
}

export default function WalletButton() {
  const { address, isConnected, chainId } = useAccount();
  const { connect, connectors, isPending, error } = useConnect();
  const { disconnect } = useDisconnect();
  const { switchChain, isPending: isSwitching } = useSwitchChain();

  const [menuOpen, setMenuOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState("");
  const [mounted, setMounted] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  const qorexConnector = connectors.find(
    (connector) => connector.id === "qorex"
  );

  useEffect(() => {
    if (!menuOpen) return;

    function handlePointerDown(event: PointerEvent) {
      if (
        menuRef.current &&
        !menuRef.current.contains(event.target as Node)
      ) {
        setMenuOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setMenuOpen(false);
    }

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [menuOpen]);

  async function copyAddress() {
    if (!address) return;

    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);
      setCopyError("");
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopyError("Copy failed. Please copy the address manually.");
    }
  }

  if (!mounted) {
    return (
      <div
        aria-hidden="true"
        className="h-10 w-[140px] rounded-xl border border-slate-200 bg-white/70 dark:border-white/10 dark:bg-white/5"
      />
    );
  }

  if (isConnected && address && chainId !== dianaTestnet.id) {
    return (
      <button
        type="button"
        onClick={() => switchChain({ chainId: dianaTestnet.id })}
        disabled={isSwitching}
        className="flex h-10 items-center gap-2 rounded-xl bg-amber-500 px-3 text-xs font-semibold text-white transition hover:bg-amber-600 disabled:opacity-60"
      >
        <WalletIcon className="h-4 w-4" />
        <span>{isSwitching ? "Switching..." : "Switch to Diana"}</span>
      </button>
    );
  }

  if (isConnected && address) {
    return (
      <div ref={menuRef} className="relative">
        <button
          type="button"
          onClick={() => setMenuOpen((open) => !open)}
          aria-expanded={menuOpen}
          aria-haspopup="menu"
          className="flex h-10 max-w-[170px] items-center gap-2 rounded-xl border border-[#DCD6FF] bg-[#F1EFFF] px-2.5 text-xs font-semibold text-[#5945C7] transition hover:border-[#BDB2FF] hover:bg-[#E8E5FF] sm:px-3"
        >
          <WalletIcon className="h-4 w-4 shrink-0" />
          <span className="truncate">{shortenAddress(address)}</span>
          <svg
            viewBox="0 0 20 20"
            className={`h-3.5 w-3.5 shrink-0 transition-transform ${menuOpen ? "rotate-180" : ""}`}
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <path d="m5 7 5 5 5-5" />
          </svg>
        </button>

        {menuOpen && (
          <div
            role="menu"
            className="absolute right-0 top-full z-[100] mt-2 w-64 max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-slate-200 bg-white p-2 shadow-xl"
          >
            <div className="border-b border-slate-100 px-3 py-3">
              <p className="text-xs font-medium text-slate-500">
                Connected with QoreX
              </p>
              <p className="mt-1 break-all text-sm font-semibold text-slate-900">
                {shortenAddress(address)}
              </p>
              <p className="mt-1 text-xs text-emerald-600">
                ● Connected to Diana
              </p>
            </div>

            <button
              type="button"
              role="menuitem"
              onClick={copyAddress}
              className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm text-slate-700 hover:bg-slate-50"
            >
              <CopyIcon />
              <span>{copied ? "Address copied" : "Copy address"}</span>
            </button>

            <a
              role="menuitem"
              href={`https://explore.qore.network/address/${address}`}
              target="_blank"
              rel="noreferrer"
              onClick={() => setMenuOpen(false)}
              className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm text-slate-700 hover:bg-slate-50"
            >
              <ExternalLinkIcon />
              <span>View on Diana Explorer</span>
            </a>

            {copyError && (
              <p className="px-3 py-2 text-xs text-red-600">{copyError}</p>
            )}

            <div className="my-1 border-t border-slate-100" />

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false);
                disconnect();
              }}
              className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-medium text-red-600 hover:bg-red-50"
            >
              <DisconnectIcon />
              <span>Disconnect QoreX</span>
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col items-end gap-2">
      <button
        type="button"
        disabled={!qorexConnector || isPending}
        onClick={() => {
          if (qorexConnector) connect({ connector: qorexConnector });
        }}
        aria-label="Connect QoreX wallet"
        className="flex h-10 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 transition hover:border-[#C9C0FF] hover:bg-[#F5F3FF] hover:text-[#5945C7] disabled:cursor-not-allowed disabled:opacity-60"
      >
        <WalletIcon className="h-4 w-4" />
        <span>
          {isPending
            ? "Connecting to QoreX..."
            : "Connect QoreX"}
        </span>
      </button>

      {error && (
        <p className="max-w-[260px] break-words text-right text-xs text-red-600">
          QoreX connection failed: {error.message}
        </p>
      )}

      {!qorexConnector && (
        <p className="text-xs text-red-600">
          QoreX connector is unavailable.
        </p>
      )}
    </div>
  );
}
