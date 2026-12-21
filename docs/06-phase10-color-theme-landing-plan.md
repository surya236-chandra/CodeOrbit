# 06 — Phase 10 Plan: Color Polish, Developer Theme Switcher & Modernized Landing Page (`v2.2.0`)

> **Status:** Approved — In Implementation
> **Scope Selected by Owner:** Color Polish (`Orbit Aurora` default), 4-Theme Dev Switcher (UI + Monaco Editor Sync), Semantic Language/Framework Accents, Modernized Production Landing Page, **DSA Topic Study Suggestions with Official Links**, and **Contextual In-Workspace Official Documentation Sidebar**
> **Companion Rules:** [01 Architecture](./01-architecture.md) · [02 Security Rules](./02-security-rules.md) · [04 Anti-Hallucination Instructions](./04-anti-hallucination-instructions.md) · [05 Memory Recall](./05-memory-update-recall.md)

---

## 1. Design Philosophy — "Little Colorful, Still Pro Coding IDE"

CodeOrbit's UI currently uses flat monochrome slate (`#0b1020`) with a single sky-blue accent (`#38bdf8`), and the landing page still carries Phase 1 placeholder text (`"Phase 1 Foundation"`, `"arriving in Phase 2"`, public `/dev/ui` link).

This upgrade adds **tasteful, functional developer color** without sacrificing focus or turning noisy:

- **Deep Dark Canvas First:** Low-glare dark surfaces remain primary so code stays readable for long sessions.
- **Restrained Ambient Accents (8%–14% opacity):** Subtle cyan/violet/emerald radial highlights on hero/top headers and active states — never garish neon backgrounds.
- **Functional Semantic Color:** Languages, frameworks, file types, active tabs, and verdicts carry consistent color cues (React cyan, TypeScript blue, JavaScript amber, Vue emerald, Svelte orange, Python indigo, FastAPI teal, Express lime, Next.js violet, Java rose, C++ purple).
- **Accessibility & Motion Safety:** All interactive elements keep WCAG AA contrast (`>= 4.5:1`), visible `:focus-visible` outlines, and full `prefers-reduced-motion` support.

---

## 2. Synchronized 4-Theme Developer Palette (UI + Monaco Editor)

Every theme applies both CSS custom properties (`data-theme` on `<html>`) and a matching custom **Monaco Editor** theme registered on the lazy Monaco chunk.

| Theme ID           | Display Name         | Role        | Canvas    | Surface   | Primary Accent            | Secondary Accent                         | Monaco Theme ID     |
| ------------------ | -------------------- | ----------- | --------- | --------- | ------------------------- | ---------------------------------------- | ------------------- |
| `orbit-aurora`     | **Orbit Aurora**     | **Default** | `#090d1a` | `#11182c` | `#38bdf8` (Cyan)          | `#a78bfa` (Violet) + `#34d399` (Emerald) | `codeorbit-aurora`  |
| `tokyo-night`      | **Tokyo Night**      | Optional    | `#13141f` | `#1a1b26` | `#7aa2f7` (Electric Blue) | `#bb9af7` (Magenta) + `#73daca` (Mint)   | `codeorbit-tokyo`   |
| `catppuccin-mocha` | **Catppuccin Mocha** | Optional    | `#181825` | `#1e1e2e` | `#b4befe` (Lavender)      | `#cba6f7` (Mauve) + `#94e2d5` (Teal)     | `codeorbit-mocha`   |
| `emerald-terminal` | **Emerald Terminal** | Optional    | `#07100e` | `#0c1a17` | `#10b981` (Emerald)       | `#22d3ee` (Cyan) + `#f59e0b` (Amber)     | `codeorbit-emerald` |

---

## 3. Security, Architecture & Anti-Hallucination Guardrails

1. **Strict Client Module Boundaries ([01-architecture.md](./01-architecture.md)):**
   - Shared theme state & persistence live in `client/src/lib/theme.ts` (zero cross-feature imports in `client/src/features/`).
   - Reusable UI primitives (`ThemeSwitcher`, `LanguageBadge`) live in `client/src/shared-ui/`.
2. **XSS & Storage Hardening ([02-security-rules.md](./02-security-rules.md)):**
   - Theme selection uses `safeStorageGet` / `safeStorageSet` (EC-089 safe in private browsing) and validates strictly against the frozen `THEME_IDS` whitelist (`orbit-aurora | tokyo-night | catppuccin-mocha | emerald-terminal`).
   - Any tampered, unknown, or malformed storage value immediately falls back to `orbit-aurora`. Never inject dynamic CSS strings or `dangerouslySetInnerHTML`.
3. **Zero Fake Stats / Zero Stale Copy ([04-anti-hallucination-instructions.md](./04-anti-hallucination-instructions.md) AH-01/AH-05):**
   - Landing page highlights **only real, live capabilities** verified in this repository: 17 starter templates, Firecracker Linux microVMs (Node 24, Python 3.14, Java 21, C++ 17), 1-click Live Dev Server Preview, Dual AI (Google Gemini + Groq), GitHub OAuth Import & Secret-Scanned Push, 36 original DSA problems, and offline-resilient Monaco editing.
   - Zero fabricated user counts, fake reviews, or placeholder metrics.
4. **Performance & Bundle Discipline:**
   - Monaco custom themes register inside `client/src/lib/monaco/setup.ts` so the Landing Page & Dashboard remain lightweight and do **not** pull Monaco into the entry bundle.

---

## 4. Phased Implementation Plan

### Phase 10.1 — Theme Engine, CSS Tokens, Language Badges & Monaco Theme Sync

- **Files to Create / Update:**
  - `client/src/lib/theme.ts` — `THEME_IDS`, `THEME_METADATA`, `useTheme()`, `applyThemeToDocument()`, `getStoredTheme()`, `setStoredTheme()`, cross-tab `storage` listener, `getMonacoThemeId(themeId)`.
  - `client/src/styles/tokens.css` — Theme CSS variables (`--co-bg-canvas`, `--co-bg-surface`, `--co-bg-elevated`, `--co-border`, `--co-accent`, `--co-accent-secondary`, `--co-accent-glow`, `--co-brand-gradient`) for all 4 `html[data-theme="..."]` themes + subtle `.co-aurora-bg` / `.co-card-accent` utility classes.
  - `client/src/lib/monaco/setup.ts` — `registerCodeOrbitMonacoThemes()` defining `codeorbit-aurora`, `codeorbit-tokyo`, `codeorbit-mocha`, and `codeorbit-emerald` on Monaco's `editor.defineTheme`.
  - `client/src/shared-ui/ThemeSwitcher.tsx` — Compact popover/dropdown switcher with 3-dot palette previews for each theme (accessible keyboard navigation + `aria-expanded` / `aria-label`).
  - `client/src/shared-ui/LanguageBadge.tsx` — Single canonical semantic color map for all languages (`javascript`, `typescript`, `python`, `java`, `cpp`, `html`, etc.) and all 17 template badges.
  - `client/src/app/App.tsx` — Initialize saved theme on mount so zero flash of wrong theme occurs.
  - `client/src/lib/__tests__/theme.test.ts` — Unit tests (`TC-P10-01`, `TC-P10-02`, `TC-P10-03`).

### Phase 10.2 — App Shell, Navigation & Primitives Color Polish

- **Files to Update:**
  - `client/src/shared-ui/Layouts.tsx`:
    - Brand logo badge with subtle Orbit Aurora gradient border/icon.
    - Active-route pill highlighting (`useLocation`) with clean lucide icons on Dashboard, DSA Practice, Docs Hub, Analytics, Extensions, Settings, Admin.
    - Compact `ThemeSwitcher` embedded in the top navbar (and Auth header).
    - Subtle low-opacity top aurora ambient backdrop driven by `--co-accent-glow`.
  - `client/src/shared-ui/Primitives.tsx`:
    - Connect `Button` (`primary` uses theme accent gradient/solid with crisp hover), `Input` focus borders, and `Card` subtle elevation hover border to CSS theme tokens so all 4 themes feel genuinely cohesive across every page.

### Phase 10.3 — Modernized Production Landing Page

- **Files to Update:**
  - `client/src/features/auth/AuthPages.tsx` (`LandingPage` + subtle polish on `LoginPage`/`RegisterPage` links):
    - Remove outdated `"Phase 1 Foundation"`, `"arriving in Phase 2"`, and public `/dev/ui` header link.
    - **Hero Section:** Crisp developer headline, subtle Orbit Aurora radial mesh, live capability pills (`Firecracker Linux VMs`, `17 Frameworks`, `Gemini + Groq AI`, `36 DSA Problems`), primary/secondary CTAs, and an authentic **code + live terminal preview card** on the right (styled like a real IDE window with syntax-colored code + terminal output).
    - **Supported Stack Strip:** Tastefully colored badges for React 19, Next.js, Vue 3, Svelte 5, TypeScript, Express, Python FastAPI, Flask, Java 21, and C++ 17.
    - **Feature Grid (6 Real Verified Pillars):** Isolated Firecracker Execution, 1-Click Live Preview & Package Manager, Dual AI Coding Assistant, GitHub Import & Secret-Scanned Push, Deterministic DSA Practice Judge, and Security-First Architecture.

### Phase 10.4 — Dashboard, Workspace & Practice Color Harmonization

- **Files to Update:**
  - `client/src/features/dashboard/DashboardPage.tsx` — Semantic colored template/language badges + subtle colored left/top accent border per project card + crisp gradient `+ Create Sandbox` CTA.
  - `client/src/features/workspace/WorkspacePage.tsx` — Bind Monaco `<Editor theme={monacoTheme} />` (main + split editor) to active theme, add colored language badge in header, add compact theme selector in the bottom status bar, and add **Switch Color Theme** commands inside `Ctrl+K` Command Palette.
  - `client/src/features/practice/ProblemWorkspacePage.tsx` & `PracticeDashboardPage.tsx` — Sync DSA Monaco editor to active theme + subtle semantic topic/difficulty accent polish.
  - `client/src/features/settings/AccountSettingsPage.tsx` — Add an **Appearance & Editor Theme** card showing all 4 theme swatch cards so users can also customize appearance from Settings.

### Phase 10.5 — DSA Topic Study Suggestions & In-Workspace Official Documentation Sidebar

- **Files to Create / Update:**
  - `client/src/lib/officialDocs.ts` — Curated authoritative external-only study guides (`TC-AH-P5-02` compliant: title, official `https://` URL, source label, short original summary — zero copied third-party prose) covering:
    1. All **15 canonical `DSA_TOPICS`** (`basics`, `arrays`, `strings`, `hashing`, `two-pointers`, `sliding-window`, `stack`, `linked-list`, `trees`, `graphs`, `dp`, `binary-search`, `greedy`, `math`, `heaps`) with suggested sub-concepts to study, official algorithm guides (`cp-algorithms.com`, `usaco.guide`), and **per-language official standard-library docs** (MDN, Python Docs, OpenJDK 21, cppreference) that automatically switch when the user changes solving language.
    2. Contextual workspace docs detector inspecting the active file extension, project template, and `package.json` / `requirements.txt` packages to surface official links (React, Next.js, Vite, Vue, Svelte, TypeScript, MDN, Node.js, Express, FastAPI, Flask, Python, Java 21, C++17, Tailwind, Zod, Mongoose, MongoDB, Redis).
  - `server/src/seeds/docsCatalog.ts` — Enrich backend Curated Docs Hub catalog with official links for Vite, Next.js, Vue 3, Svelte 5, FastAPI, Flask, Zod, CP-Algorithms, and USACO Guide.
  - `client/src/features/workspace/WorkspaceDocsPanel.tsx` — Dedicated **Official Docs** sidebar panel reachable from the VS Code Activity Bar (`BookOpen` icon) and `Ctrl+K` Command Palette, showing **"Relevant to Current File & Stack"** links at the top, searchable official docs catalog, and 1-click bookmarking into Docs Hub.
  - `client/src/features/practice/ProblemWorkspacePage.tsx` — Add **Suggested Topics & Official Study Links** card inside the Description view + dedicated **Study Docs** tab showing concepts to revise and clickable official docs tailored to the problem's topic + selected coding language.

---

## 5. Automated Test Cases & Verification Gate

| Test ID       | Target File                                     | Assertion                                                                                                                                                                                                                                                            |
| ------------- | ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **TC-P10-01** | `client/src/lib/__tests__/theme.test.ts`        | Default theme resolves to `orbit-aurora` when storage is empty or unavailable (private mode `EC-089`).                                                                                                                                                               |
| **TC-P10-02** | `client/src/lib/__tests__/theme.test.ts`        | Invalid, unknown, or XSS-like values in `localStorage` (`"<script>"`, `"unknown"`) are rejected and safely fall back to `orbit-aurora`.                                                                                                                              |
| **TC-P10-03** | `client/src/lib/__tests__/theme.test.ts`        | Selecting each of the 4 themes updates `document.documentElement.dataset.theme`, persists to storage, and maps 1:1 to its Monaco theme ID (`codeorbit-aurora`, `codeorbit-tokyo`, `codeorbit-mocha`, `codeorbit-emerald`).                                           |
| **TC-P10-04** | `client/src/lib/__tests__/theme.test.ts`        | `LanguageBadge` color map covers every `PROJECT_LANGUAGES` and every `TEMPLATE_IDS` entry with non-empty accessible badge classes.                                                                                                                                   |
| **TC-P10-05** | `client/src/lib/__tests__/officialDocs.test.ts` | All **15** `DSA_TOPICS` have non-empty study concepts, official guides, and per-language docs for all 4 MVP languages (`javascript`, `python`, `java`, `cpp`); every URL is strictly `https://` official domain (zero `javascript:` / `http:` / non-official links). |
| **TC-P10-06** | `client/src/lib/__tests__/officialDocs.test.ts` | Contextual workspace docs detector returns matching official docs for React/Vite, FastAPI/Python, Express/Node, Java, and C++ workspaces based on template, active file, and dependencies.                                                                           |
| **TC-P10-07** | Full Monorepo Gate                              | `npm run format`, `npm run lint` (0 errors/warnings), `npm run typecheck` (5/5), `npm run build` (5/5, Monaco stays lazy-split), `npm test` (all suites green), `npm audit --omit=dev` (0 prod vulns).                                                               |

---

## 6. Post-Build Verification Checklist

1. Build & pass all tests locally (`TC-P10-01` – `TC-P10-06`).
2. Update [`docs/05-memory-update-recall.md`](./05-memory-update-recall.md) with Session #14 details.
3. Commit and push to `origin/main` and confirm Vercel production deployment (`https://codeorbit-ide.vercel.app`) is `READY` with HTTP `200 OK`.
4. Visually verify **Landing Page, Dashboard, Workspace (Monaco theme sync), and DSA Practice** across all 4 themes with zero console/runtime errors.
