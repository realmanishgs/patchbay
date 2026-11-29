import "./styles.css";
import { listen } from "@tauri-apps/api/event";
import {
  api,
  type GalleryView,
  type InstalledPlugin,
  type PluginEntry,
  type Progress,
} from "./api";
import { fuzzyScore } from "./fuzzy";
import { applyPlatformChrome, installNativeGuards } from "./native";
import * as library from "./library";
import { brandsHtml } from "./brands";
import { icon } from "./icons";
import { esc, fmtBytes } from "./util";

type Mode = "gallery" | "library" | "brands" | "settings";

interface Toast {
  text: string;
  error: boolean;
}

interface UiState {
  view: GalleryView | null;
  query: string;
  category: string;
  format: string;
  license: string;
  progress: Map<string, Progress>;
  vendor: string | null;
  toast: Toast | null;
  checking: boolean;
  updatingAll: boolean;
  mode: Mode;
  detailId: string | null;
  preview: { id: string; url: string | null; loading: boolean; error: string | null } | null;
}

const state: UiState = {
  view: null,
  query: "",
  category: "all",
  format: "all",
  license: "all",
  progress: new Map(),
  vendor: null,
  toast: null,
  checking: false,
  updatingAll: false,
  mode: "gallery",
  detailId: null,
  preview: null,
};

const $ = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`missing element #${id}`);
  return el as T;
};

function platformKey(): "win_x64" | "mac_universal" | "linux_x64" {
  const ua = navigator.userAgent;
  if (/Windows/i.test(ua)) return "win_x64";
  if (/Macintosh|Mac OS/i.test(ua)) return "mac_universal";
  return "linux_x64";
}

function fmtTime(unix: number | null): string {
  if (!unix) return "never";
  return new Date(unix * 1000).toLocaleString();
}

function toast(text: string, error = false): void {
  state.toast = { text, error };
  renderBanner();
  window.setTimeout(() => {
    if (state.toast?.text === text) {
      state.toast = null;
      renderBanner();
    }
  }, 6000);
}

/* ---------- shell (rendered once; only the regions below are re-rendered) ---------- */

const CATEGORIES: [string, string][] = [
  ["all", "All"],
  ["synth", "Synths"],
  ["effect", "Effects"],
  ["sampler", "Samplers"],
  ["daw", "DAWs & hosts"],
  ["utility", "Utilities"],
];

const MODES: { id: Mode; label: string; headline: string }[] = [
  { id: "gallery", label: "Discover", headline: "Free tools for your studio." },
  { id: "library", label: "Library", headline: "Everything on this computer." },
  { id: "brands", label: "Brands", headline: "The people who make them." },
  { id: "settings", label: "Settings", headline: "Make it yours." },
];

function mountShell(): void {
  $("app").innerHTML = `
    <main class="content">
      <header class="topbar">
        <div class="topbar-inner">
          <span class="wordmark">Patchbay</span>
          <nav id="modes" class="tabs" aria-label="Sections"></nav>
          <label class="search">
            ${icon("search")}
            <input id="search" type="search" autocomplete="off" spellcheck="false" aria-label="Search" placeholder="Search" />
          </label>
        </div>
      </header>
      <div class="page">
        <h1 class="headline"><span id="title">Discover.</span> <span id="subtitle"></span></h1>
        <div id="banner" class="mb-6 empty:hidden"></div>
        <div id="gallery-view">
          <div class="flex flex-wrap items-center gap-3">
            <div id="chips" class="chips" role="group" aria-label="Category"></div>
            <div class="ml-auto flex items-center gap-2">
              <select id="f-format" class="select" aria-label="Format">
                <option value="all">Any format</option>
                <option value="vst3">VST3</option>
                <option value="clap">CLAP</option>
                <option value="au">AU</option>
              </select>
              <select id="f-license" class="select" aria-label="License">
                <option value="all">Any license</option>
                <option value="open">Open source</option>
                <option value="commercial">Commercial</option>
              </select>
            </div>
          </div>
          <div id="brand-filter" class="mt-4 empty:hidden"></div>
          <div id="grid" class="card-grid mt-6"></div>
        </div>
        <section id="library-view" hidden></section>
        <section id="brands-view" hidden></section>
        <section id="settings-view" hidden></section>
        <footer class="foot">
          <p id="status"></p>
          <button class="link-btn" data-action="check" id="btn-check"><span id="check-label">Check for updates</span></button>
        </footer>
      </div>
    </main>
    <div id="toast" class="toast-host" aria-live="polite"></div>
    <div id="confirm"></div>
    <div id="drawer"></div>`;
  renderChips();
  renderModes();

  $<HTMLInputElement>("search").addEventListener("input", (e) => {
    const value = (e.target as HTMLInputElement).value;
    if (state.mode === "library") {
      library.setQuery(value);
      return;
    }
    state.query = value;
    // Searching from Brands or Settings jumps to the results.
    if (state.mode !== "gallery") {
      setMode("gallery");
      (e.target as HTMLInputElement).value = value;
    }
    renderGrid();
  });
  const filters = [
    ["f-format", "format"],
    ["f-license", "license"],
  ] as const;
  for (const [id, key] of filters) {
    $<HTMLSelectElement>(id).addEventListener("change", (e) => {
      state[key] = (e.target as HTMLSelectElement).value;
      renderGrid();
    });
  }
}

function renderModes(): void {
  const updates = state.view?.updates.length ?? 0;
  $("modes").innerHTML = MODES.map((m) => {
    const badge =
      m.id === "gallery" && updates ? `<span class="badge" title="Updates available">${updates}</span>` : "";
    return `<button data-action="mode" data-value="${m.id}" ${state.mode === m.id ? 'aria-current="page"' : ""}>${m.label}${badge}</button>`;
  }).join("");
  const current = MODES.find((m) => m.id === state.mode);
  $("title").textContent = `${current?.label}.`;
  $("subtitle").textContent = current?.headline ?? "";
}

function setMode(mode: Mode): void {
  if (state.mode === mode) return;
  state.mode = mode;
  if (state.detailId) closeDetail();
  renderModes();
  renderBanner();
  for (const m of MODES) $(`${m.id}-view`).hidden = m.id !== mode;
  const search = $<HTMLInputElement>("search");
  search.placeholder = mode === "library" ? "Filter installed" : "Search";
  search.value = mode === "library" ? "" : state.query;
  if (mode === "library") {
    library.setQuery("");
    library.ensureLoaded();
  } else if (mode === "brands") {
    renderBrands();
  } else if (mode === "settings") {
    renderSettings();
  }
  document.querySelector(".content")?.scrollTo(0, 0);
}

function renderChips(): void {
  $("chips").innerHTML = CATEGORIES.map(
    ([value, label]) =>
      `<button data-action="category" data-value="${value}" aria-pressed="${state.category === value}">${esc(label)}</button>`,
  ).join("");
}

/* ---------- rendering ---------- */

function installedMap(view: GalleryView): Map<string, InstalledPlugin> {
  return new Map(view.installed.map((i) => [i.id, i]));
}

function visiblePlugins(view: GalleryView): PluginEntry[] {
  const q = state.query.trim();
  const scored = view.catalog.plugins
    .filter((p) => state.category === "all" || p.category === state.category)
    .filter((p) => !state.vendor || p.vendor === state.vendor)
    .filter((p) => state.format === "all" || p.formats.includes(state.format))
    .filter((p) => state.license === "all" || (state.license === "open") === p.open_source)
    .map((p) => ({
      p,
      score: q
        ? Math.max(
            fuzzyScore(q, p.name) * 2,
            fuzzyScore(q, p.vendor),
            fuzzyScore(q, p.category),
            fuzzyScore(q, p.description ?? ""),
          )
        : 0,
    }))
    .filter((x) => !q || x.score >= 0);
  scored.sort((a, b) => (q ? b.score - a.score : a.p.name.localeCompare(b.p.name)));
  return scored.map((x) => x.p);
}

function progressHtml(p: Progress): string {
  const label =
    p.phase === "download"
      ? "Downloading"
      : p.phase === "verify"
        ? "Verifying SHA-256"
        : p.phase === "install"
          ? "Installing"
          : "Finishing";
  const hasTotal = p.total !== null && p.total > 0;
  const pct = hasTotal ? Math.min(100, (p.received / (p.total as number)) * 100) : null;
  const bytes = hasTotal
    ? `${fmtBytes(p.received)} / ${fmtBytes(p.total as number)}`
    : fmtBytes(p.received);
  const bar =
    pct === null
      ? `<div class="meter"><div class="w-1/3 animate-pulse"></div></div>`
      : `<div class="meter"><div style="width:${pct.toFixed(1)}%"></div></div>`;
  return `<div class="w-36 space-y-1">
    <div class="text-right text-[11px] tabular-nums text-secondary" title="${bytes}">${label}${pct === null ? "" : ` ${pct.toFixed(0)}%`}</div>
    ${bar}
  </div>`;
}

function actionHtml(p: PluginEntry, view: GalleryView, inst: InstalledPlugin | undefined): string {
  const progress = state.progress.get(p.id);
  if (progress) return progressHtml(progress);
  if (!p.assets[platformKey()]) {
    return `<span class="text-xs text-tertiary">Not for this OS</span>`;
  }
  if (!inst) {
    return `<button class="pill" data-action="install" data-id="${esc(p.id)}">Install</button>`;
  }
  if (view.updates.includes(p.id)) {
    return `<button class="pill pill-filled" data-action="install" data-id="${esc(p.id)}">Update</button>`;
  }
  return `<span class="flex items-center gap-1 text-xs text-secondary">${icon("check")}Installed</span>`;
}

function formatsLabel(p: PluginEntry): string {
  return p.formats.map((f) => f.toUpperCase()).join(" · ");
}

function cardHtml(p: PluginEntry, view: GalleryView, installed: Map<string, InstalledPlugin>): string {
  return `<article class="card" data-action="open" data-id="${esc(p.id)}" tabindex="0" role="button" aria-label="${esc(p.name)} details">
    <h2 class="card-title">${esc(p.name)}</h2>
    <p class="mt-1 truncate text-[13px] text-tertiary">${esc(p.vendor)}</p>
    <p class="mt-3 line-clamp-2 text-sm leading-relaxed text-secondary">${esc(p.description ?? "")}</p>
    <div class="mt-auto flex min-h-8 items-center justify-between gap-3 pt-5">
      <span class="flex min-w-0 items-center gap-2 text-xs text-tertiary">
        <span class="dot dot-${esc(p.category)}"></span><span class="truncate">${esc(formatsLabel(p) || "Standalone")}</span>
      </span>
      <span class="shrink-0">${actionHtml(p, view, installed.get(p.id))}</span>
    </div>
  </article>`;
}

function fact(label: string, value: string): string {
  return `<div class="fact"><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`;
}

const STRATEGY_LABEL: Record<string, string> = {
  bundle_extract: "Copies plugin bundle",
  silent_installer: "Silent installer",
  portable_app: "Portable app",
};

function previewHtml(p: PluginEntry): string {
  if (!p.screenshot) return "";
  const pv = state.preview?.id === p.id ? state.preview : null;
  if (pv?.url) {
    return `<img src="${esc(pv.url)}" alt="${esc(p.name)} screenshot" class="w-full rounded-xl" decoding="async" />`;
  }
  if (pv?.loading) return `<div class="preview-box animate-pulse">Loading preview…</div>`;
  return `<button class="preview-box" data-action="preview" data-id="${esc(p.id)}">
    <span>Load preview image</span>
    <span class="text-[11px] font-normal text-tertiary">${pv?.error ? esc(pv.error) : "Fetched on demand, never stored"}</span>
  </button>`;
}

function detailHtml(p: PluginEntry, view: GalleryView): string {
  const inst = installedMap(view).get(p.id);
  const about = (p.about ?? p.description ?? "")
    .split(/\n{2,}/)
    .filter(Boolean)
    .map((para) => `<p>${esc(para)}</p>`)
    .join("");
  const tags = p.tags.map((tg) => `<span class="tag">${esc(tg)}</span>`).join("");
  const platforms = (["win_x64", "mac_universal", "linux_x64"] as const)
    .filter((k) => p.assets[k])
    .map((k) => (k === "win_x64" ? "Windows" : k === "mac_universal" ? "macOS" : "Linux"))
    .join(", ");
  const published = p.latest.published_at ? new Date(p.latest.published_at).toLocaleDateString() : "—";
  const home = p.homepage
    ? `<div class="group-list mt-3 flex items-center justify-between gap-3 px-3 py-2">
        <span class="truncate text-xs text-secondary">${esc(p.homepage.replace(/^https?:\/\//, ""))}</span>
        <button class="link-btn shrink-0" data-action="copy" data-text="${esc(p.homepage)}">Copy link</button>
      </div>`
    : "";
  return `
    <div class="scrim" data-action="close-detail"></div>
    <aside role="dialog" aria-modal="true" aria-label="${esc(p.name)}" class="detail">
      <div class="sticky top-0 z-10 flex h-0 justify-end"><button class="icon-btn" data-action="close-detail" aria-label="Close">${icon("close")}</button></div>
      <div class="text-center">
        <h2 class="px-8 text-4xl font-semibold tracking-tight">${esc(p.name)}</h2>
        <p class="mt-2 text-base text-secondary">${esc(p.vendor)}</p>
        <div class="mt-5 flex min-h-9 items-center justify-center" id="drawer-action">${actionHtml(p, view, inst)}</div>
      </div>
      <div class="mx-auto mt-8 max-w-lg space-y-4 text-[15px] leading-relaxed text-body">${about}</div>
      ${tags ? `<div class="mt-5 flex flex-wrap justify-center gap-1.5">${tags}</div>` : ""}
      ${p.screenshot ? `<div class="mt-6" id="drawer-preview">${previewHtml(p)}</div>` : ""}
      <h3 class="group-title mt-7">Information</h3>
      <dl class="group-list">
        ${fact("Latest version", p.latest.version)}
        ${fact("Installed version", inst ? inst.installed_version : "Not installed")}
        ${fact("License", `${p.license}${p.open_source ? "" : " (commercial)"}`)}
        ${fact("Formats", formatsLabel(p) || "Standalone")}
        ${fact("Platforms", platforms || "None")}
        ${fact("Released", published)}
        ${fact("Install method", STRATEGY_LABEL[p.install_strategy] ?? p.install_strategy)}
        ${p.auth_type !== "none" ? fact("Requires", "Vendor license key") : ""}
      </dl>
      ${home}
    </aside>`;
}

function findPlugin(id: string | null): PluginEntry | undefined {
  return id ? state.view?.catalog.plugins.find((p) => p.id === id) : undefined;
}

function renderDetail(): void {
  const drawer = $("drawer");
  const p = findPlugin(state.detailId);
  if (!p || !state.view) {
    drawer.innerHTML = "";
    return;
  }
  drawer.innerHTML = detailHtml(p, state.view);
}

/** Cheap in-place refresh used for install progress so the drawer keeps its scroll position. */
function renderDetailAction(): void {
  const p = findPlugin(state.detailId);
  const slot = document.getElementById("drawer-action");
  if (!p || !slot || !state.view) return;
  slot.innerHTML = actionHtml(p, state.view, installedMap(state.view).get(p.id));
}

function renderPreview(): void {
  const p = findPlugin(state.detailId);
  const slot = document.getElementById("drawer-preview");
  if (p && slot) slot.innerHTML = previewHtml(p);
}

function openDetail(id: string): void {
  closePreview();
  state.detailId = id;
  renderDetail();
}

function closeDetail(): void {
  closePreview();
  state.detailId = null;
  renderDetail();
}

function closePreview(): void {
  if (state.preview?.url) URL.revokeObjectURL(state.preview.url);
  state.preview = null;
}

const MAX_PREVIEW_BYTES = 6 * 1024 * 1024;

/** Fetches the screenshot once, on request, bypassing the HTTP cache; the blob is dropped on close. */
async function loadPreview(id: string): Promise<void> {
  const p = findPlugin(id);
  if (!p?.screenshot || state.preview?.loading) return;
  closePreview();
  state.preview = { id, url: null, loading: true, error: null };
  renderPreview();
  try {
    const res = await fetch(p.screenshot, { cache: "no-store", referrerPolicy: "no-referrer" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const blob = await res.blob();
    if (blob.size > MAX_PREVIEW_BYTES) throw new Error("image too large");
    if (state.detailId !== id) return;
    state.preview = { id, url: URL.createObjectURL(blob), loading: false, error: null };
  } catch (e) {
    if (state.detailId !== id) return;
    state.preview = { id, url: null, loading: false, error: `Could not load (${String(e)})` };
  }
  renderPreview();
}

function renderGrid(): void {
  const grid = $("grid");
  const view = state.view;
  if (!view) {
    grid.innerHTML = Array.from({ length: 8 }, () => `<div class="skeleton"></div>`).join("");
    return;
  }
  const installed = installedMap(view);
  const plugins = visiblePlugins(view);
  grid.innerHTML = plugins.length
    ? plugins.map((p) => cardHtml(p, view, installed)).join("")
    : `<div class="col-span-full py-16 text-center">
        <p class="text-sm font-semibold">No results</p>
        <p class="mt-1 text-xs text-secondary">Try a different search, category or format.</p>
      </div>`;
  $("brand-filter").innerHTML = state.vendor
    ? `<button class="tag-btn" data-action="clear-brand" aria-label="Clear brand filter">${esc(state.vendor)} ${icon("close")}</button>`
    : "";
  $("status").textContent = `${view.catalog.plugins.length} in catalog. Checked ${fmtTime(view.last_checked)}.`;
}

function renderBanner(): void {
  const updates = state.view?.updates.length ?? 0;
  const onAppViews = state.mode === "gallery" || state.mode === "library";
  $("banner").innerHTML = updates && onAppViews
    ? `<div class="panel flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
        <p class="text-sm font-semibold">${updates} update${updates === 1 ? " is" : "s are"} available</p>
        <button class="pill pill-filled" data-action="update-all" ${state.updatingAll ? "disabled" : ""}>
          ${state.updatingAll ? "Updating…" : "Update All"}
        </button>
      </div>`
    : "";
  $("toast").innerHTML = state.toast
    ? `<div role="status" class="toast ${state.toast.error ? "toast-error" : ""}">${esc(state.toast.text)}</div>`
    : "";
  $<HTMLButtonElement>("btn-check").disabled = state.checking;
  $("check-label").textContent = state.checking ? "Checking…" : "Check for updates";
}

function renderBrands(): void {
  $("brands-view").innerHTML = state.view ? brandsHtml(state.view.catalog.plugins) : "";
}

const FOLDERS: [string, string, keyof GalleryView["paths"]][] = [
  ["path-vst3", "VST3", "vst3"],
  ["path-clap", "CLAP", "clap"],
  ["path-vst2", "VST2 (.dll)", "vst2"],
  ["path-au", "AU (macOS)", "au"],
];

function settingsHtml(view: GalleryView): string {
  const vendorRows = view.vendors.length
    ? view.vendors
        .map(
          (v) => `
          <div class="space-y-2 px-4 py-3">
            <div class="flex items-center justify-between text-sm">
              <span class="font-semibold">${esc(v.label)}</span>
              <span class="text-xs ${v.configured ? "text-success" : "text-secondary"}">${v.configured ? "Key stored" : "No key"}</span>
            </div>
            <div class="flex gap-2">
              <input type="password" autocomplete="off" data-key-input="${esc(v.key_name)}"
                aria-label="License key for ${esc(v.label)}" placeholder="License key" class="field min-w-0 flex-1" />
              <button class="pill" data-action="save-key" data-key="${esc(v.key_name)}" data-auth="${esc(v.auth_type)}">Save</button>
              ${v.configured ? `<button class="link-btn text-danger" data-action="clear-key" data-key="${esc(v.key_name)}">Remove</button>` : ""}
            </div>
          </div>`,
        )
        .join("")
    : `<p class="px-4 py-3 text-sm text-secondary">No plugin in the catalog needs a license key yet.</p>`;

  return `
    <div>
      <h2 class="group-title">Install folders</h2>
      <div class="group-list">
        ${FOLDERS.map(
          ([id, label, key]) => `<label class="flex items-center gap-4 px-4 py-2.5 text-sm">
            <span class="w-24 shrink-0">${label}</span>
            <input id="${id}" class="field min-w-0 flex-1" value="${esc(view.paths[key])}" spellcheck="false" />
          </label>`,
        ).join("")}
      </div>
      <div class="mt-2 flex items-start justify-between gap-4">
        <p class="group-note">Leave a field empty for the system default. Changing a folder doesn’t move existing plugins. Imported .dll files go to the VST2 folder.</p>
        <button class="pill pill-filled shrink-0" data-action="save-paths">Save</button>
      </div>

      <h2 class="group-title mt-8">Vendor licenses</h2>
      <div class="group-list">${vendorRows}</div>
      <p class="group-note mt-2">Keys are stored in your system keychain and exchanged with the vendor for short-lived download links.</p>
    </div>`;
}

function renderSettings(): void {
  $("settings-view").innerHTML = state.view ? settingsHtml(state.view) : "";
}

/** `resetForms` rebuilds Settings; background refreshes leave it so typed text survives. */
function renderAll(resetForms: boolean): void {
  renderModes();
  renderBanner();
  renderGrid();
  if (state.detailId) {
    if (findPlugin(state.detailId)) renderDetailAction();
    else closeDetail();
  }
  if (state.mode === "brands") renderBrands();
  if (state.mode === "settings" && (resetForms || !$("settings-view").childElementCount)) renderSettings();
}

/* ---------- actions ---------- */

async function load(refreshModal = false): Promise<void> {
  try {
    state.view = await api.getGallery();
  } catch (e) {
    toast(`Could not load the catalog: ${String(e)}`, true);
  }
  renderAll(refreshModal);
}

async function install(id: string): Promise<void> {
  if (state.progress.has(id)) return;
  state.progress.set(id, { id, phase: "download", received: 0, total: null });
  renderGrid();
  try {
    const record = await api.install(id);
    toast(`${record.id} installed (v${record.installed_version})`);
  } catch (e) {
    toast(`Install failed: ${String(e)}`, true);
  } finally {
    state.progress.delete(id);
    await load();
  }
}

async function updateAll(): Promise<void> {
  if (state.updatingAll) return;
  state.updatingAll = true;
  renderBanner();
  try {
    const outcomes = await api.updateAll();
    const failed = outcomes.filter((o) => !o.ok);
    if (failed.length) {
      toast(`${outcomes.length - failed.length} updated, ${failed.length} failed: ${failed[0].error ?? ""}`, true);
    } else {
      toast(outcomes.length ? `${outcomes.length} plugin(s) updated` : "Nothing to update");
    }
  } catch (e) {
    toast(`Update failed: ${String(e)}`, true);
  } finally {
    state.updatingAll = false;
    await load();
  }
}

async function checkNow(): Promise<void> {
  state.checking = true;
  renderBanner();
  try {
    const pending = await api.checkNow();
    toast(pending ? `${pending} update(s) found` : "Everything is up to date");
  } catch (e) {
    toast(`Check failed: ${String(e)}`, true);
  } finally {
    state.checking = false;
    await load();
  }
}

async function savePaths(): Promise<void> {
  const value = (id: string) => $<HTMLInputElement>(id).value.trim();
  try {
    await api.savePaths({ vst3: value("path-vst3"), clap: value("path-clap"), au: value("path-au"), vst2: value("path-vst2") });
    toast("Install folders saved");
  } catch (e) {
    toast(String(e), true);
  }
  await load(true);
}

async function saveKey(keyName: string, authType: string): Promise<void> {
  const input = document.querySelector<HTMLInputElement>(`input[data-key-input="${CSS.escape(keyName)}"]`);
  const secret = input?.value.trim() ?? "";
  if (!secret) {
    toast("Enter a license key first", true);
    return;
  }
  try {
    await api.setVendorKey(keyName, authType, secret);
    toast("License key saved to the OS keychain");
  } catch (e) {
    toast(String(e), true);
  }
  await load(true);
}

async function clearKey(keyName: string): Promise<void> {
  try {
    await api.clearVendorKey(keyName);
    toast("License key removed");
  } catch (e) {
    toast(String(e), true);
  }
  await load(true);
}

/* ---------- wiring ---------- */

let gridFrame = 0;
function scheduleGrid(): void {
  if (gridFrame) return;
  gridFrame = window.requestAnimationFrame(() => {
    gridFrame = 0;
    renderGrid();
    renderDetailAction();
  });
}

function bindEvents(): void {
  document.addEventListener("click", (ev) => {
    const el = (ev.target as HTMLElement).closest<HTMLElement>("[data-action]");
    if (!el) return;
    switch (el.dataset.action) {
      case "mode":
        setMode((el.dataset.value ?? "gallery") as Mode);
        break;
      case "brand":
        state.vendor = el.dataset.value ?? null;
        state.category = "all";
        state.query = "";
        renderChips();
        setMode("gallery");
        renderGrid();
        break;
      case "clear-brand":
        state.vendor = null;
        renderGrid();
        break;
      case "open":
        openDetail(el.dataset.id ?? "");
        break;
      case "close-detail":
        closeDetail();
        break;
      case "preview":
        void loadPreview(el.dataset.id ?? "");
        break;
      case "copy":
        void navigator.clipboard
          ?.writeText(el.dataset.text ?? "")
          .then(() => toast("Link copied"))
          .catch(() => toast("Could not copy the link", true));
        break;
      case "category":
        state.category = el.dataset.value ?? "all";
        renderChips();
        renderGrid();
        break;
      case "install":
        void install(el.dataset.id ?? "");
        break;
      case "update-all":
        void updateAll();
        break;
      case "check":
        void checkNow();
        break;
      case "save-paths":
        void savePaths();
        break;
      case "save-key":
        void saveKey(el.dataset.key ?? "", el.dataset.auth ?? "license_key_header");
        break;
      case "clear-key":
        void clearKey(el.dataset.key ?? "");
        break;
    }
  });

  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape") {
      if (library.closeDialog()) return;
      if (state.detailId) {
        closeDetail();
      }
    }
    const card = (ev.target as HTMLElement).closest<HTMLElement>("article[data-action='open']");
    if (card && (ev.key === "Enter" || ev.key === " ") && ev.target === card) {
      ev.preventDefault();
      openDetail(card.dataset.id ?? "");
    }
  });
}

async function init(): Promise<void> {
  installNativeGuards();
  applyPlatformChrome();
  mountShell();
  bindEvents();
  library.initLibrary({
    toast,
    reloadGallery: () => load(),
    vst2Folder: () => state.view?.paths.vst2 ?? "",
    isActive: () => state.mode === "library",
  });
  await listen<Progress>("install-progress", (event) => {
    const { id, phase } = event.payload;
    // `done` and `error` are terminal; clearing here also covers updates started from the tray.
    if (phase === "done" || phase === "error") state.progress.delete(id);
    else state.progress.set(id, event.payload);
    scheduleGrid();
  });
  await listen<number>("catalog-updated", () => {
    void load();
  });
  await load();
}

void init();
