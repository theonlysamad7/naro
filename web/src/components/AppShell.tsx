"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import WalletButton from "./WalletButton";

const navigation = [
  { label: "Overview", href: "/", icon: "⌂" },
  { label: "Explore bounties", href: "/#bounties", icon: "◈" },
  { label: "Create a bounty", href: "/create", icon: "+" },
  { label: "My submissions", href: "/submissions", icon: "▤" },
  { label: "Profile", href: "/profile", icon: "◎" },
];

export default function AppShell({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const [theme, setTheme] = useState<"light" | "dark">("light");

  useEffect(() => {
    const saved = window.localStorage.getItem("naro-theme");
    const initial = saved === "dark" ? "dark" : "light";
    setTheme(initial);
    document.documentElement.dataset.theme = initial;
  }, []);

  function toggleTheme() {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.dataset.theme = next;
    window.localStorage.setItem("naro-theme", next);
  }

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!menuOpen) return;

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setMenuOpen(false);
    }

    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [menuOpen]);

  return (
    <div className="naro-shell">
      <header className="naro-header">
        <div className="flex items-center gap-3">
          <button
            type="button"
            className="naro-icon-button"
            aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((open) => !open)}
          >
            {menuOpen ? (
              <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="m18 6-12 12M6 6l12 12" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M4 7h16M4 12h16M4 17h16" />
              </svg>
            )}
          </button>

          <a href="/" className="naro-brand" aria-label="Naro home">
            <span className="naro-brand-mark" aria-hidden="true">
  <svg viewBox="0 0 40 40" width="32" height="32" fill="none">
    <rect width="40" height="40" rx="12" fill="#6754D9"/>
    <path d="M9 29V11L22 29V11" stroke="white" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round"/>
    <path d="M20 11H26C30 11 32 13.5 32 17S30 23 26 23H20M26 23L32 29" stroke="#C9BEFF" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>
</span>
            <span>Naro</span>
          </a>
        </div>

        <div className="naro-header-actions">
          <button
            type="button"
            className="naro-icon-button"
            onClick={toggleTheme}
            aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
            title={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
          >
            {theme === "dark" ? (
              <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M20.5 14.2A8.5 8.5 0 0 1 9.8 3.5 8.5 8.5 0 1 0 20.5 14.2Z" />
              </svg>
            )}
          </button>
          <WalletButton />
        </div>
      </header>

      {menuOpen && (
        <>
          <button
            type="button"
            className="naro-menu-backdrop"
            aria-label="Close navigation menu"
            onClick={() => setMenuOpen(false)}
          />
          <nav className="naro-drawer" aria-label="Main navigation">
            <p className="naro-nav-label">Workspace</p>
            {navigation.map((item) => {
              const active =
                item.href === "/"
                  ? pathname === "/"
                  : item.href === "/#bounties"
                    ? pathname === "/"
                    : pathname === item.href ||
                      pathname.startsWith(`${item.href}/`);

              return (
                <a
                  key={item.href}
                  href={item.href}
                  className={`naro-nav-link${active ? " active" : ""}`}
                  onClick={() => setMenuOpen(false)}
                >
                  <span className="w-5 text-center text-lg">{item.icon}</span>
                  <span>{item.label}</span>
                </a>
              );
            })}

            <div className="naro-drawer-footer">
              <div className="flex items-center gap-2 font-semibold text-[var(--foreground)]">
  <span className="naro-brand-mark" aria-hidden="true">
    <svg viewBox="0 0 40 40" width="28" height="28" fill="none">
      <rect width="40" height="40" rx="12" fill="#6754D9"/>
      <path d="M9 29V11L22 29V11" stroke="white" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round"/>
      <path d="M20 11H26C30 11 32 13.5 32 17S30 23 26 23H20M26 23L32 29" stroke="#C9BEFF" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>
  </span>
  <span>Naro</span>
</div>
              <p>Built for the QoreChain ecosystem</p>
              <p className="mt-2">Diana Testnet · QOR rewards</p>
            </div>
          </nav>
        </>
      )}

      <main className="naro-main">{children}</main>
    </div>
  );
}
