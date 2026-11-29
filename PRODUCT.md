# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Hobby and home-studio music producers who want plugins installed, updated and cleaned up without fuss.

## Product Purpose

A desktop app (Tauri, tray daemon) that lets producers discover open-source plugins, DAWs and audio tools, install and update them silently, and remove what they no longer need, including leftover data. Discovering and managing carry equal weight.

## Positioning

No server and no account: a static catalog built from public manifests, SHA-256-verified installs, and a library that works on plugins from any source.

## Operating Context

Used between recording and production sessions on a producer's own computer, mostly Windows. The app lives in the tray; its window is created on demand.

## Capabilities and Constraints

- Gallery (search, filters, plugin details, opt-in preview image), Library (all plugins on disk, guarded uninstall, import of loose files), Brands, Settings.
- Low resource use: no bundled web fonts, no cached images, no heavy UI libraries.
- Strict CSP; images only on demand from raw.githubusercontent.com.
- Paid plugins may be supported later, only to ease downloading and updating them (vendor license keys already exist in the catalog format). Not committed.

## Brand Commitments

- Product name: Patchbay.
- Pralaya is the owner's own brand and gets a place in a Brands section. No logo, description, links or releases for Pralaya have been supplied yet; do not invent them.

## Evidence on Hand

37 real catalog entries in `registry/plugins/`, with descriptions and some repository screenshots. No users, ratings or download counts exist; do not fabricate any.

## Product Principles

1. Never surprise the user with a destructive action.
2. Show what is really on this machine.
3. Stay light enough to forget it is running.
4. Vendors keep their own identity; the app does not invent claims about them.

## Accessibility & Inclusion

Dark theme. Keyboard operable, visible focus, reduced-motion respected.
