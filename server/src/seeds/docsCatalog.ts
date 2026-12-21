import type { DocCatalogEntryDto } from '@codeorbit/shared';

/**
 * Curated official developer documentation catalog (Phase 5.3 / TC-AH-P5-02).
 * Stores ONLY title, official external URL, language metadata, and a short
 * original summary (never republishes third-party documentation text).
 */
export const CURATED_DOCS_CATALOG: readonly DocCatalogEntryDto[] = [
  {
    docKey: 'mdn-js-guide',
    title: 'MDN JavaScript Guide',
    url: 'https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide',
    language: 'javascript',
    category: 'Language Reference',
    summary: 'Official Mozilla guide covering modern ES syntax, closures, promises, and modules.',
    tags: ['js', 'es6', 'async', 'fundamentals']
  },
  {
    docKey: 'mdn-array-ref',
    title: 'MDN Array Methods Reference',
    url: 'https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Array',
    language: 'javascript',
    category: 'Standard Library',
    summary: 'Quick reference for map, filter, reduce, sort, and immutable array methods.',
    tags: ['js', 'arrays', 'dsa']
  },
  {
    docKey: 'ts-handbook',
    title: 'TypeScript Handbook',
    url: 'https://www.typescriptlang.org/docs/handbook/intro.html',
    language: 'typescript',
    category: 'Language Reference',
    summary:
      'Core TypeScript type system concepts: narrowing, generics, utility types, and strict mode.',
    tags: ['ts', 'types', 'generics']
  },
  {
    docKey: 'nodejs-api',
    title: 'Node.js v24 API Documentation',
    url: 'https://nodejs.org/docs/latest-v24.x/api/',
    language: 'javascript',
    category: 'Runtime',
    summary: 'Official Node.js runtime APIs for fs, crypto, http, streams, and child_process.',
    tags: ['node', 'backend', 'runtime']
  },
  {
    docKey: 'python-docs',
    title: 'Python 3.12 Official Documentation',
    url: 'https://docs.python.org/3.12/',
    language: 'python',
    category: 'Language Reference',
    summary: 'Python 3.12 standard library, data structures, collections, heapq, and typing.',
    tags: ['python', 'stdlib', 'dsa']
  },
  {
    docKey: 'python-collections',
    title: 'Python collections & heapq Modules',
    url: 'https://docs.python.org/3.12/library/collections.html',
    language: 'python',
    category: 'Standard Library',
    summary: 'Essential DSA containers including deque, Counter, defaultdict, and binary heaps.',
    tags: ['python', 'deque', 'heap', 'dsa']
  },
  {
    docKey: 'java-21-api',
    title: 'OpenJDK 21 Java SE API Docs',
    url: 'https://docs.oracle.com/en/java/javase/21/docs/api/index.html',
    language: 'java',
    category: 'Language Reference',
    summary: 'Official Java 21 class library including java.util collections, streams, and I/O.',
    tags: ['java', 'jdk21', 'collections']
  },
  {
    docKey: 'cpp-reference',
    title: 'cppreference C++17 Standard Library',
    url: 'https://en.cppreference.com/w/cpp',
    language: 'cpp',
    category: 'Language Reference',
    summary:
      'Reference for C++17 STL containers, algorithms, iterators, and complexity guarantees.',
    tags: ['cpp', 'stl', 'algorithms']
  },
  {
    docKey: 'mdn-html',
    title: 'MDN HTML Elements Reference',
    url: 'https://developer.mozilla.org/en-US/docs/Web/HTML/Element',
    language: 'html',
    category: 'Web Platform',
    summary: 'Semantic HTML5 elements, forms, landmarks, and accessibility attributes.',
    tags: ['html', 'web', 'a11y']
  },
  {
    docKey: 'mdn-css',
    title: 'MDN CSS Layout & Flexbox/Grid',
    url: 'https://developer.mozilla.org/en-US/docs/Learn/CSS/CSS_layout',
    language: 'css',
    category: 'Web Platform',
    summary: 'Guides for CSS Grid, Flexbox, responsive media queries, and custom properties.',
    tags: ['css', 'layout', 'web']
  },
  {
    docKey: 'react-docs',
    title: 'React 19 Official Reference',
    url: 'https://react.dev/reference/react',
    language: 'typescript',
    category: 'Frontend Framework',
    summary: 'Hooks, components, Suspense, Error Boundaries, and rendering patterns in React.',
    tags: ['react', 'hooks', 'ui']
  },
  {
    docKey: 'tailwind-docs',
    title: 'Tailwind CSS Documentation',
    url: 'https://tailwindcss.com/docs',
    language: 'css',
    category: 'Styling',
    summary:
      'Utility-first styling reference for spacing, colors, responsive grids, and dark mode.',
    tags: ['css', 'tailwind', 'styling']
  },
  {
    docKey: 'express-docs',
    title: 'Express.js Routing & Middleware Guide',
    url: 'https://expressjs.com/en/guide/routing.html',
    language: 'javascript',
    category: 'Backend Framework',
    summary: 'HTTP routers, error-handling middleware, and security best practices in Express.',
    tags: ['express', 'api', 'node']
  },
  {
    docKey: 'mongodb-manual',
    title: 'MongoDB Manual & Indexing Guide',
    url: 'https://www.mongodb.com/docs/manual/indexes/',
    language: 'database',
    category: 'Database',
    summary: 'Compound indexes, TTL collections, aggregation pipelines, and atomic operators.',
    tags: ['mongodb', 'database', 'indexes']
  },
  {
    docKey: 'redis-docs',
    title: 'Redis Commands & Data Types',
    url: 'https://redis.io/docs/latest/commands/',
    language: 'database',
    category: 'Cache & Queue',
    summary: 'Reference for Redis atomic counters, Lua scripting, TTL keys, and pub/sub.',
    tags: ['redis', 'cache', 'ratelimit']
  },
  {
    docKey: 'git-scm-book',
    title: 'Pro Git Official Book',
    url: 'https://git-scm.com/book/en/v2',
    language: 'git',
    category: 'Version Control',
    summary: 'Branching, merging, rebasing, resolving conflicts, and .gitignore rules.',
    tags: ['git', 'github', 'vcs']
  },
  {
    docKey: 'owasp-cheatsheets',
    title: 'OWASP Security Cheat Sheet Series',
    url: 'https://cheatsheetseries.owasp.org/',
    language: 'security',
    category: 'Security',
    summary: 'Practical defenses for authentication, CSRF, CSP, input validation, and sandboxing.',
    tags: ['security', 'csrf', 'auth', 'csp']
  },
  {
    docKey: 'vite-docs',
    title: 'Vite Official Guide & Config',
    url: 'https://vite.dev/guide/',
    language: 'javascript',
    category: 'Frontend Framework',
    summary:
      'Fast dev server, HMR, plugin setup, and production bundling for React, Vue, and Svelte.',
    tags: ['vite', 'react', 'vue', 'svelte', 'frontend']
  },
  {
    docKey: 'nextjs-docs',
    title: 'Next.js App Router Documentation',
    url: 'https://nextjs.org/docs/app',
    language: 'typescript',
    category: 'Frontend Framework',
    summary:
      'Layouts, Server/Client Components, Route Handlers, and file-based routing in Next.js.',
    tags: ['nextjs', 'react', 'typescript', 'ssr']
  },
  {
    docKey: 'vue3-docs',
    title: 'Vue 3 Official Guide',
    url: 'https://vuejs.org/guide/introduction.html',
    language: 'javascript',
    category: 'Frontend Framework',
    summary: 'Composition API, reactive state, Single-File Components, and component props.',
    tags: ['vue', 'vue3', 'frontend']
  },
  {
    docKey: 'svelte5-docs',
    title: 'Svelte 5 Official Documentation',
    url: 'https://svelte.dev/docs/svelte/overview',
    language: 'javascript',
    category: 'Frontend Framework',
    summary: 'Svelte 5 runes ($state, $derived, $effect) and zero-overhead reactive UI.',
    tags: ['svelte', 'frontend', 'runes']
  },
  {
    docKey: 'fastapi-docs',
    title: 'FastAPI Official Tutorial',
    url: 'https://fastapi.tiangolo.com/tutorial/',
    language: 'python',
    category: 'Backend Framework',
    summary: 'Typed Python REST APIs, Pydantic validation, dependency injection, and Swagger UI.',
    tags: ['fastapi', 'python', 'api', 'uvicorn']
  },
  {
    docKey: 'flask-docs',
    title: 'Flask Official Quickstart',
    url: 'https://flask.palletsprojects.com/en/stable/quickstart/',
    language: 'python',
    category: 'Backend Framework',
    summary: 'Minimal Python web routing, JSON responses, templates, and application factories.',
    tags: ['flask', 'python', 'web', 'api']
  },
  {
    docKey: 'zod-docs',
    title: 'Zod Schema Validation Reference',
    url: 'https://zod.dev/',
    language: 'typescript',
    category: 'Validation',
    summary: 'TypeScript-first schema validation, strict objects, safeParse, and type inference.',
    tags: ['zod', 'typescript', 'validation', 'api']
  },
  {
    docKey: 'usaco-dsa-guide',
    title: 'USACO Guide — Algorithms & DSA Curriculum',
    url: 'https://usaco.guide/',
    language: 'cpp',
    category: 'DSA & Algorithms',
    summary: 'Structured study guides for prefix sums, two pointers, binary search, trees, and DP.',
    tags: ['dsa', 'algorithms', 'competitive', 'study']
  },
  {
    docKey: 'cp-algorithms',
    title: 'CP-Algorithms — Data Structures & Graph Reference',
    url: 'https://cp-algorithms.com/',
    language: 'cpp',
    category: 'DSA & Algorithms',
    summary: 'Open-source algorithmic reference for graphs, strings, number theory, and heaps.',
    tags: ['dsa', 'graphs', 'strings', 'math']
  },
  {
    docKey: 'docker-security',
    title: 'Docker Container Security Hardening',
    url: 'https://docs.docker.com/engine/security/',
    language: 'devops',
    category: 'Containers',
    summary:
      'Linux capabilities, seccomp profiles, read-only filesystems, and non-root containers.',
    tags: ['docker', 'sandbox', 'containers']
  }
];
