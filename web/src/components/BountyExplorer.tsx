import Link from "next/link";
import DeadlineCountdown from "./DeadlineCountdown";

type Bounty = {
  id: string;
  category: string;
  tag: string;
  title: string;
  description: string;
  reward: string;
  time: string;
  deadline?: string;
  submissions: string;
  creator: string;
  winners?: number;
};

const categories = [
  "All Tasks",
  "Research",
  "Development",
  "Writing",
  "Design",
  "Community",
  "Bug Hunt",
];

function displayCreator(creator: string) {
  if (/^0x[a-fA-F0-9]{40}$/.test(creator)) {
    return `${creator.slice(0, 6)}...${creator.slice(-4)}`;
  }
  return creator;
}

function ArrowRight() {
  return <span aria-hidden="true">→</span>;
}

function SearchIcon() {
  return (
    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-4-4" />
    </svg>
  );
}

export default function BountyExplorer({
  bounties,
  search = "",
  category = "All Tasks",
}: {
  bounties: Bounty[];
  search?: string;
  category?: string;
}) {
  const searchValue = search.trim().toLowerCase();

  const filtered = bounties.filter((bounty) => {
    const categoryMatches =
      category === "All Tasks" ||
      bounty.category.toLowerCase() === category.toLowerCase();

    const searchMatches =
      searchValue === "" ||
      [
        bounty.id,
        bounty.category,
        bounty.tag,
        bounty.title,
        bounty.description,
        bounty.reward,
        bounty.creator,
      ]
        .join(" ")
        .toLowerCase()
        .includes(searchValue);

    return categoryMatches && searchMatches;
  });

  const buildHref = (nextCategory: string) => {
    const params = new URLSearchParams();

    if (search.trim()) params.set("search", search.trim());
    if (nextCategory !== "All Tasks") params.set("category", nextCategory);

    const query = params.toString();
    return query ? `/?${query}#bounties` : "/#bounties";
  };

  return (
    <div>
      <form
        action="/"
        method="GET"
        className="naro-surface p-3"
      >
        <div className="flex items-center gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface-soft)] px-3 py-2.5 sm:px-4">
          <span className="text-[var(--muted)]"><SearchIcon /></span>
          <input
            name="search"
            defaultValue={search}
            placeholder="Search by keyword, skill, or bounty ID..."
            className="min-w-0 flex-1 bg-transparent text-sm text-[var(--foreground)] outline-none placeholder:text-[var(--muted)]"
          />

          {category !== "All Tasks" && (
            <input type="hidden" name="category" value={category} />
          )}

          <button
            type="submit"
            className="rounded-lg bg-[var(--primary)] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-[var(--primary-hover)]"
          >
            Search
          </button>
        </div>

        <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
          {categories.map((item) => (
            <Link
              key={item}
              href={buildHref(item)}
              className={
                category === item
                  ? "whitespace-nowrap rounded-full border border-[var(--accent)] bg-[var(--surface-soft)] px-4 py-2 text-xs font-bold text-[var(--primary)]"
                  : "whitespace-nowrap rounded-full border border-[var(--border)] bg-[var(--surface)] px-4 py-2 text-xs font-semibold text-[var(--muted)] transition hover:border-[var(--accent)] hover:text-[var(--primary)]"
              }
            >
              {item}
            </Link>
          ))}
        </div>
      </form>

      <div className="mb-4 mt-4 flex items-center justify-between text-xs text-[var(--muted)]">
        <span>Showing <strong className="text-[var(--foreground)]">{filtered.length}</strong> bounties</span>
        <span>{category}</span>
      </div>

      {filtered.length > 0 ? (
        <div className="grid gap-4 lg:grid-cols-2">
          {filtered.map((bounty) => (
            <article
              key={bounty.id}
              className="naro-surface flex flex-col p-5 transition duration-200 hover:-translate-y-1 hover:border-[var(--accent)] sm:p-6"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-2">
                  <span className="rounded-full bg-[var(--surface-soft)] px-3 py-1 text-[11px] font-bold text-[var(--primary)]">
                    {bounty.category}
                  </span>
                  <span className="rounded-full border border-[var(--border)] px-3 py-1 text-[11px] font-semibold text-[var(--muted)]">
                    {bounty.tag}
                  </span>
                  {bounty.winners && bounty.winners > 0 && (
                    <span className="rounded-full border border-[var(--border)] px-3 py-1 text-[11px] font-semibold text-[var(--muted)]">
                      {bounty.winners} {bounty.winners === 1 ? "winner" : "winners"}
                    </span>
                  )}
                </div>
                <span className="rounded-full border border-[var(--border)] bg-[var(--surface-soft)] px-3 py-1 text-[11px] font-bold text-[var(--primary)]">
                  Open
                </span>
              </div>

              <h3 className="mt-5 text-lg font-bold tracking-tight text-[var(--foreground)]">
                {bounty.title}
              </h3>
              <p className="mt-2 flex-1 text-sm leading-6 text-[var(--muted)]">
                {bounty.description}
              </p>

              <div className="mt-5 grid grid-cols-2 gap-x-3 gap-y-4 border-y border-[var(--border)] py-4 sm:grid-cols-4">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--muted)]">Reward</p>
                  <p className="mt-1 text-sm font-bold text-[var(--foreground)]">{bounty.reward}</p>
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--muted)]">Deadline</p>
                  <p className="mt-1 text-sm font-semibold text-[var(--foreground)]">
                    {bounty.deadline
                      ? <DeadlineCountdown deadline={bounty.deadline} fallback={bounty.time} />
                      : <DeadlineCountdown fallback={bounty.time} />}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--muted)]">Submissions</p>
                  <p className="mt-1 text-sm font-semibold text-[var(--foreground)]">{bounty.submissions}</p>
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--muted)]">Creator</p>
                  <p className="mt-1 truncate text-sm font-semibold text-[var(--foreground)]">{displayCreator(bounty.creator)}</p>
                </div>
              </div>

              <Link
                href={`/bounties/${bounty.id}`}
                className="mt-4 inline-flex w-fit self-start items-center gap-2 rounded-lg bg-[var(--primary)] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-[var(--primary-hover)]"
              >
                View bounty <ArrowRight />
              </Link>
            </article>
          ))}
        </div>
      ) : (
        <div className="naro-surface border-dashed px-6 py-14 text-center">
          <p className="text-base font-bold text-[var(--foreground)]">No bounties found</p>
          <p className="mt-2 text-sm text-[var(--muted)]">
            Try another keyword or choose a different category.
          </p>
          <Link
            href="/#bounties"
            className="mt-5 inline-flex rounded-xl bg-[var(--primary)] px-4 py-2.5 text-sm font-semibold text-white"
          >
            Clear filters
          </Link>
        </div>
      )}
    </div>
  );
}
