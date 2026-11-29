/**
 * Brands view. Featured brands are listed here; their plugins appear automatically once a
 * catalog manifest uses the same `vendor` name. Add only facts the brand owner supplies.
 */
import type { PluginEntry } from "./api";
import { icon } from "./icons";
import { esc } from "./util";

const FEATURED: { name: string }[] = [{ name: "Pralaya" }];

const plural = (n: number) => `${n} item${n === 1 ? "" : "s"}`;

export function brandsHtml(plugins: PluginEntry[]): string {
  const counts = new Map<string, number>();
  for (const p of plugins) counts.set(p.vendor, (counts.get(p.vendor) ?? 0) + 1);

  const featured = FEATURED.map(({ name }) => {
    const n = counts.get(name) ?? 0;
    const footer = n
      ? `<button class="pill pill-on-brand" data-action="brand" data-value="${esc(name)}">View ${plural(n)}</button>`
      : `<p class="text-sm text-white/80">No releases in the catalog yet.</p>`;
    return `<article class="brand-hero">
      <h2 class="brand-wordmark">${esc(name)}</h2>
      ${footer}
    </article>`;
  }).join("");

  const featuredNames = new Set(FEATURED.map((f) => f.name));
  const others = [...counts]
    .filter(([name]) => !featuredNames.has(name))
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(
      ([name, n]) => `<li><button class="brand-row" data-action="brand" data-value="${esc(name)}">
        <span class="min-w-0 flex-1 truncate text-left font-semibold">${esc(name)}</span>
        <span class="text-xs text-secondary">${plural(n)}</span>
        <span class="text-tertiary">${icon("chevron")}</span>
      </button></li>`,
    )
    .join("");

  return `${featured}
    <h2 class="group-title mt-14">All brands</h2>
    <ul class="brand-grid">${others}</ul>`;
}
