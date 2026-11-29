/** Inline SVG icons: one 1.6px stroke on a 24px grid, sized by the surrounding text. */
const PATHS = {
  search: '<circle cx="11" cy="11" r="6.500"/><path d="m16 16 4 4"/>',
  close: '<path d="m7 7 10 10M17 7 7 17"/>',
  check: '<path d="m5 12.500 4.500 4.500L19 7.500"/>',
  chevron: '<path d="m9.500 6 6 6-6 6"/>',
} as const;

export function icon(name: keyof typeof PATHS): string {
  return `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PATHS[name]}</svg>`;
}
