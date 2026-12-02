import Link from "next/link";
import BountyExplorer from "../components/BountyExplorer";
import { getBounties } from "../data/bounties-server";

function ArrowRight() {
  return <span aria-hidden="true">→</span>;
}

function ShieldIcon() {
  return (
    <svg viewBox="0 0 24 24" width="25" height="25" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 3 20 6v5c0 5-3.3 8.6-8 10-4.7-1.4-8-5-8-10V6l8-3Z" />
      <path d="m9 12 2 2 4-4" />
    </svg>
  );
}

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ search?: string; category?: string }>;
}) {
  const [params, bounties] = await Promise.all([
    searchParams,
    getBounties(),
  ]);

  const search = params.search ?? "";
  const category = params.category ?? "All Tasks";

  return (
    <div className="space-y-12 sm:space-y-16">
      <section className="relative isolate overflow-hidden rounded-[28px] border border-white/20 bg-gradient-to-br from-[#241653] via-[#45318f] to-[#6754D9] px-6 py-12 text-white shadow-[0_24px_80px_rgba(45,28,112,0.35)] sm:px-10 sm:py-16 lg:px-14 lg:py-20">
        <div className="pointer-events-none absolute -right-24 -top-32 -z-10 h-96 w-96 rounded-full bg-[#C9BEFF] opacity-25 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-40 left-1/4 -z-10 h-80 w-80 rounded-full bg-[#A99BFF] opacity-20 blur-3xl" />

        <div className="max-w-3xl">
          <div className="mb-7 inline-flex items-center gap-2 rounded-full border border-white/25 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white shadow-inner backdrop-blur-xl">
            <span className="h-2 w-2 rounded-full bg-[#C9BEFF] shadow-[0_0_12px_#C9BEFF]" />
            QoreChain Diana Testnet
            <span className="text-white/50">·</span>
            QOR rewards
          </div>

          <h1 className="text-4xl font-bold leading-[1.08] tracking-[-0.045em] text-white sm:text-5xl lg:text-7xl">
            Good work deserves
            <span className="block bg-gradient-to-r from-white via-[#E5DEFF] to-[#BDB0FF] bg-clip-text text-transparent">real rewards.</span>
          </h1>

          <p className="mt-6 max-w-2xl text-base leading-8 text-white/80 sm:text-lg">
            Discover opportunities, contribute your skills, and earn rewards.
            Naro brings bounty creators and contributors together with
            QoreChain smart-contract escrow.
          </p>

          <div className="mt-9 flex flex-wrap gap-3">
            <Link
              href="#bounties"
              className="inline-flex items-center gap-3 rounded-xl border border-white/20 bg-white/20 px-6 py-3.5 text-sm font-bold text-white shadow-lg shadow-black/10 backdrop-blur-xl transition hover:-translate-y-0.5 hover:bg-white/30"
            >
              Explore bounties <ArrowRight />
            </Link>
            <Link
              href="/create"
              className="inline-flex items-center gap-3 rounded-xl border border-white/25 bg-black/10 px-6 py-3.5 text-sm font-bold text-white backdrop-blur-xl transition hover:border-[var(--accent)] hover:bg-[var(--surface-soft)]"
            >
              Create a bounty <span aria-hidden="true">＋</span>
            </Link>
          </div>

          <div className="mt-9 flex flex-wrap gap-x-6 gap-y-3 text-xs font-medium text-white/75">
            <span className="flex items-center gap-2">
              <span className="text-[#C9BEFF]">◆</span>
              Smart-contract escrow
            </span>
            <span className="flex items-center gap-2">
              <span className="text-[var(--primary)]">◆</span>
              QoreX security
            </span>
            <span className="flex items-center gap-2">
              <span className="text-[var(--primary)]">◆</span>
              On-chain rewards
            </span>
          </div>
        </div>

        <div className="mt-12 grid grid-cols-2 gap-3 border-t border-white/20 pt-6 sm:mt-16 sm:grid-cols-3 sm:gap-6">
          <div>
            <p className="text-xs font-medium text-white/60">Network</p>
            <p className="mt-1 text-sm font-bold text-white">QoreChain</p>
          </div>
          <div>
            <p className="text-xs font-medium text-white/60">Reward asset</p>
            <p className="mt-1 text-sm font-bold text-white">QOR</p>
          </div>
          <div className="col-span-2 sm:col-span-1">
            <p className="text-xs font-medium text-white/60">Account security</p>
            <p className="mt-1 text-sm font-bold text-white">QoreX · ML-DSA-87</p>
          </div>
        </div>
      </section>

      <section>
        <div className="mb-6 flex flex-col gap-2">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-[var(--primary)]">
            How Naro works
          </p>
          <h2 className="text-2xl font-bold tracking-tight text-[var(--foreground)] sm:text-3xl">
            From task to reward
          </h2>
          <p className="max-w-2xl text-sm leading-6 text-[var(--muted)]">
            A straightforward workflow for creating tasks, reviewing work,
            and distributing rewards.
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[
            ["01", "Create", "A creator publishes a bounty and locks its reward in escrow."],
            ["02", "Contribute", "Contributors complete the task and submit their work."],
            ["03", "Review", "The creator reviews submissions and assigns winning positions."],
            ["04", "Reward", "Finalized rewards are distributed through the smart contract."],
          ].map(([number, title, description]) => (
            <article
              key={number}
              className="relative overflow-hidden rounded-2xl border border-white/20 bg-gradient-to-br from-[#6754D9] to-[#392879] p-5 text-white shadow-[0_12px_32px_rgba(65,45,145,0.20)] backdrop-blur-xl transition hover:-translate-y-1"
            >
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-white/25 bg-white/15 text-xs font-bold text-white shadow-inner backdrop-blur-lg">
                {number}
              </span>
              <h3 className="mt-5 text-base font-bold text-white">{title}</h3>
              <p className="mt-2 text-sm leading-6 text-white/75">{description}</p>
            </article>
          ))}
        </div>
      </section>

      <section id="bounties" className="scroll-mt-24">
        <div className="mb-6 flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-[var(--primary)]">
              Opportunities
            </p>
            <h2 className="mt-2 text-2xl font-bold tracking-tight text-[var(--foreground)] sm:text-3xl">
              Explore bounties
            </h2>
            <p className="mt-2 text-sm text-[var(--muted)]">
              Find a task that matches your skills.
            </p>
          </div>
          <Link
            href="/create"
            className="inline-flex w-fit items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 text-sm font-semibold text-[var(--primary)] transition hover:bg-[var(--surface-soft)]"
          >
            Post a bounty <ArrowRight />
          </Link>
        </div>

        <BountyExplorer
          bounties={bounties}
          search={search}
          category={category}
        />
      </section>

      <section className="overflow-hidden rounded-[24px] border border-[var(--border)] bg-[var(--surface-soft)] p-6 sm:p-9">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-center">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[var(--primary)] text-white">
            <ShieldIcon />
          </div>
          <div className="max-w-3xl">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[var(--primary)]">
              Escrow-backed rewards
            </p>
            <h2 className="mt-2 text-xl font-bold text-[var(--foreground)] sm:text-2xl">
              Rewards are managed by smart contracts.
            </h2>
            <p className="mt-2 text-sm leading-7 text-[var(--muted)]">
              Bounty funds are held in the escrow system while work is
              submitted and reviewed. Once winners are finalized, the creator
              can distribute the assigned rewards through the contract.
            </p>
          </div>
        </div>
      </section>

      <footer className="flex flex-col gap-3 border-t border-[var(--border)] pt-6 text-xs text-[var(--muted)] sm:flex-row sm:items-center sm:justify-between">
        <div>
          <strong className="text-sm text-[var(--foreground)]">Naro</strong>
          <span className="ml-2">A QoreChain bounty platform</span>
        </div>
        <span>Diana Testnet · QOR rewards</span>
      </footer>
    </div>
  );
}
