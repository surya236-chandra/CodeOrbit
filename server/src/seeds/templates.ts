import type {
  ProjectLanguage,
  ProjectTemplateSummary,
  TemplateCategory,
  TemplateId
} from '@codeorbit/shared';

export interface ProjectTemplateDefinition {
  id: TemplateId;
  name: string;
  language: ProjectLanguage;
  category: TemplateCategory;
  runtime: 'browser' | 'sandbox';
  popular: boolean;
  badge: string;
  tags: string[];
  defaultPort?: number;
  installCommand?: string;
  devCommand?: string;
  description: string;
  templateVersion: number;
  files: Array<{ path: string; content: string }>;
}

/**
 * Versioned starter project templates (EC-078: existing projects keep their snapshot
 * and never auto-mutate if seed templates evolve).
 */
export const PROJECT_TEMPLATES: readonly ProjectTemplateDefinition[] = [
  // ===================== FRONTEND FRAMEWORKS =====================
  {
    id: 'react-vite',
    name: 'React',
    language: 'javascript',
    category: 'frontend',
    runtime: 'sandbox',
    popular: true,
    badge: 'REACT',
    tags: ['react', 'vite', 'jsx', 'frontend', 'spa'],
    defaultPort: 5173,
    installCommand: 'npm install',
    devCommand: 'npm run dev',
    description: 'React 19 + Vite starter with hot-reload dev server on port 5173.',
    templateVersion: 2,
    files: [
      {
        path: 'package.json',
        content:
          JSON.stringify(
            {
              name: 'codeorbit-react',
              private: true,
              version: '0.1.0',
              type: 'module',
              scripts: {
                dev: 'vite --host 0.0.0.0 --port 5173',
                build: 'vite build'
              },
              dependencies: {
                react: '^19.0.0',
                'react-dom': '^19.0.0'
              },
              devDependencies: {
                '@vitejs/plugin-react': '^4.3.4',
                vite: '^6.2.0'
              }
            },
            null,
            2
          ) + '\n'
      },
      {
        path: 'vite.config.js',
        content:
          "import { defineConfig } from 'vite';\nimport react from '@vitejs/plugin-react';\n\nexport default defineConfig({\n  plugins: [react()],\n  server: { host: '0.0.0.0', port: 5173, allowedHosts: true }\n});\n"
      },
      {
        path: 'index.html',
        content:
          '<!doctype html>\n<html lang="en">\n  <head>\n    <meta charset="UTF-8" />\n    <meta name="viewport" content="width=device-width, initial-scale=1.0" />\n    <title>CodeOrbit React App</title>\n  </head>\n  <body>\n    <div id="root"></div>\n    <script type="module" src="/src/main.jsx"></script>\n  </body>\n</html>\n'
      },
      {
        path: 'src/main.jsx',
        content:
          "import React from 'react';\nimport { createRoot } from 'react-dom/client';\nimport App from './App.jsx';\nimport './styles.css';\n\ncreateRoot(document.getElementById('root')).render(<App />);\n"
      },
      {
        path: 'src/App.jsx',
        content:
          'import React, { useState } from \'react\';\n\nexport default function App() {\n  const [count, setCount] = useState(0);\n  return (\n    <main className="app">\n      <h1>Hello CodeOrbit React</h1>\n      <p>Edit <code>src/App.jsx</code> and save to hot-reload live!</p>\n      <button onClick={() => setCount((c) => c + 1)}>Count is {count}</button>\n    </main>\n  );\n}\n'
      },
      {
        path: 'src/styles.css',
        content:
          'body { margin: 0; font-family: system-ui, sans-serif; background: #0b1120; color: #f8fafc; }\n.app { max-width: 680px; margin: 4rem auto; padding: 2rem; }\nbutton { background: #38bdf8; color: #020617; border: 0; border-radius: 8px; padding: 0.6rem 1.2rem; font-weight: 600; cursor: pointer; }\n'
      }
    ]
  },
  {
    id: 'react-ts',
    name: 'React (TypeScript)',
    language: 'typescript',
    category: 'frontend',
    runtime: 'sandbox',
    popular: true,
    badge: 'TSX',
    tags: ['react', 'typescript', 'vite', 'tsx', 'frontend'],
    defaultPort: 5173,
    installCommand: 'npm install',
    devCommand: 'npm run dev',
    description: 'React 19 + TypeScript + Vite workspace with strict typechecking.',
    templateVersion: 1,
    files: [
      {
        path: 'package.json',
        content:
          JSON.stringify(
            {
              name: 'codeorbit-react-ts',
              private: true,
              version: '0.1.0',
              type: 'module',
              scripts: {
                dev: 'vite --host 0.0.0.0 --port 5173',
                build: 'vite build'
              },
              dependencies: {
                react: '^19.0.0',
                'react-dom': '^19.0.0'
              },
              devDependencies: {
                '@types/react': '^19.0.0',
                '@types/react-dom': '^19.0.0',
                '@vitejs/plugin-react': '^4.3.4',
                typescript: '^5.8.2',
                vite: '^6.2.0'
              }
            },
            null,
            2
          ) + '\n'
      },
      {
        path: 'tsconfig.json',
        content:
          JSON.stringify(
            {
              compilerOptions: {
                target: 'ES2022',
                module: 'ESNext',
                moduleResolution: 'bundler',
                jsx: 'react-jsx',
                strict: true,
                noEmit: true
              },
              include: ['src']
            },
            null,
            2
          ) + '\n'
      },
      {
        path: 'vite.config.ts',
        content:
          "import { defineConfig } from 'vite';\nimport react from '@vitejs/plugin-react';\n\nexport default defineConfig({\n  plugins: [react()],\n  server: { host: '0.0.0.0', port: 5173, allowedHosts: true }\n});\n"
      },
      {
        path: 'index.html',
        content:
          '<!doctype html>\n<html lang="en">\n  <head>\n    <meta charset="UTF-8" />\n    <meta name="viewport" content="width=device-width, initial-scale=1.0" />\n    <title>CodeOrbit React TS</title>\n  </head>\n  <body>\n    <div id="root"></div>\n    <script type="module" src="/src/main.tsx"></script>\n  </body>\n</html>\n'
      },
      {
        path: 'src/main.tsx',
        content:
          "import { StrictMode } from 'react';\nimport { createRoot } from 'react-dom/client';\nimport App from './App';\n\ncreateRoot(document.getElementById('root')!).render(\n  <StrictMode>\n    <App />\n  </StrictMode>\n);\n"
      },
      {
        path: 'src/App.tsx',
        content:
          "import { useState } from 'react';\n\nexport default function App() {\n  const [count, setCount] = useState<number>(0);\n  return (\n    <main style={{ fontFamily: 'system-ui', padding: '2rem', background: '#0b1120', color: '#f8fafc', minHeight: '100vh' }}>\n      <h1>React + TypeScript on CodeOrbit</h1>\n      <p>Install packages from the Packages sidebar or run any command in Terminal.</p>\n      <button\n        type=\"button\"\n        onClick={() => setCount((c) => c + 1)}\n        style={{ padding: '0.5rem 1rem', borderRadius: 8, border: 0, background: '#38bdf8', color: '#020617', fontWeight: 600, cursor: 'pointer' }}\n      >\n        Clicks: {count}\n      </button>\n    </main>\n  );\n}\n"
      }
    ]
  },
  {
    id: 'nextjs-starter',
    name: 'Next.js',
    language: 'typescript',
    category: 'frontend',
    runtime: 'sandbox',
    popular: true,
    badge: 'NEXT',
    tags: ['nextjs', 'react', 'typescript', 'ssr', 'app-router'],
    defaultPort: 3000,
    installCommand: 'npm install',
    devCommand: 'npm run dev',
    description: 'Next.js App Router with React 19 and API routes on port 3000.',
    templateVersion: 1,
    files: [
      {
        path: 'package.json',
        content:
          JSON.stringify(
            {
              name: 'codeorbit-nextjs',
              private: true,
              version: '0.1.0',
              scripts: {
                dev: 'next dev -H 0.0.0.0 -p 3000',
                build: 'next build',
                start: 'next start -H 0.0.0.0 -p 3000'
              },
              dependencies: {
                next: '^15.2.0',
                react: '^19.0.0',
                'react-dom': '^19.0.0'
              },
              devDependencies: {
                '@types/node': '^22.13.0',
                '@types/react': '^19.0.0',
                typescript: '^5.8.2'
              }
            },
            null,
            2
          ) + '\n'
      },
      {
        path: 'next.config.mjs',
        content:
          '/** @type {import("next").NextConfig} */\nconst nextConfig = {};\nexport default nextConfig;\n'
      },
      {
        path: 'tsconfig.json',
        content:
          JSON.stringify(
            {
              compilerOptions: {
                target: 'ES2022',
                lib: ['dom', 'dom.iterable', 'esnext'],
                allowJs: true,
                skipLibCheck: true,
                strict: false,
                noEmit: true,
                esModuleInterop: true,
                module: 'esnext',
                moduleResolution: 'bundler',
                resolveJsonModule: true,
                isolatedModules: true,
                jsx: 'preserve',
                plugins: [{ name: 'next' }]
              },
              include: ['next-env.d.ts', '**/*.ts', '**/*.tsx'],
              exclude: ['node_modules']
            },
            null,
            2
          ) + '\n'
      },
      {
        path: 'app/layout.tsx',
        content:
          "import type { ReactNode } from 'react';\n\nexport default function RootLayout({ children }: { children: ReactNode }) {\n  return (\n    <html lang=\"en\">\n      <body style={{ margin: 0, fontFamily: 'system-ui', background: '#090d16', color: '#f8fafc' }}>\n        {children}\n      </body>\n    </html>\n  );\n}\n"
      },
      {
        path: 'app/page.tsx',
        content:
          "export default function HomePage() {\n  return (\n    <main style={{ maxWidth: 720, margin: '4rem auto', padding: '2rem' }}>\n      <h1>Next.js App Router on CodeOrbit</h1>\n      <p>Edit <code>app/page.tsx</code> or add API routes under <code>app/api/</code>.</p>\n    </main>\n  );\n}\n"
      }
    ]
  },
  {
    id: 'vue-vite',
    name: 'Vue 3',
    language: 'javascript',
    category: 'frontend',
    runtime: 'sandbox',
    popular: true,
    badge: 'VUE',
    tags: ['vue', 'vue3', 'vite', 'frontend'],
    defaultPort: 5173,
    installCommand: 'npm install',
    devCommand: 'npm run dev',
    description: 'Vue 3 Composition API + Vite starter running on port 5173.',
    templateVersion: 1,
    files: [
      {
        path: 'package.json',
        content:
          JSON.stringify(
            {
              name: 'codeorbit-vue',
              private: true,
              version: '0.1.0',
              type: 'module',
              scripts: {
                dev: 'vite --host 0.0.0.0 --port 5173',
                build: 'vite build'
              },
              dependencies: {
                vue: '^3.5.13'
              },
              devDependencies: {
                '@vitejs/plugin-vue': '^5.2.1',
                vite: '^6.2.0'
              }
            },
            null,
            2
          ) + '\n'
      },
      {
        path: 'vite.config.js',
        content:
          "import { defineConfig } from 'vite';\nimport vue from '@vitejs/plugin-vue';\n\nexport default defineConfig({\n  plugins: [vue()],\n  server: { host: '0.0.0.0', port: 5173, allowedHosts: true }\n});\n"
      },
      {
        path: 'index.html',
        content:
          '<!doctype html>\n<html lang="en">\n  <head>\n    <meta charset="UTF-8" />\n    <title>CodeOrbit Vue 3</title>\n  </head>\n  <body>\n    <div id="app"></div>\n    <script type="module" src="/src/main.js"></script>\n  </body>\n</html>\n'
      },
      {
        path: 'src/main.js',
        content:
          "import { createApp } from 'vue';\nimport App from './App.vue';\n\ncreateApp(App).mount('#app');\n"
      },
      {
        path: 'src/App.vue',
        content:
          '<script setup>\nimport { ref } from "vue";\nconst count = ref(0);\n</script>\n\n<template>\n  <main style="font-family: system-ui; padding: 2rem; background: #0b1120; color: #f8fafc; min-height: 100vh;">\n    <h1>Vue 3 + Vite on CodeOrbit</h1>\n    <button @click="count++" style="padding: 0.5rem 1rem; border-radius: 8px; border: 0; background: #42b883; color: #020617; font-weight: 600; cursor: pointer;">\n      Clicked {{ count }} times\n    </button>\n  </main>\n</template>\n'
      }
    ]
  },
  {
    id: 'svelte-vite',
    name: 'Svelte 5',
    language: 'javascript',
    category: 'frontend',
    runtime: 'sandbox',
    popular: false,
    badge: 'SVELTE',
    tags: ['svelte', 'vite', 'frontend'],
    defaultPort: 5173,
    installCommand: 'npm install',
    devCommand: 'npm run dev',
    description: 'Svelte 5 + Vite reactive starter on port 5173.',
    templateVersion: 1,
    files: [
      {
        path: 'package.json',
        content:
          JSON.stringify(
            {
              name: 'codeorbit-svelte',
              private: true,
              version: '0.1.0',
              type: 'module',
              scripts: {
                dev: 'vite --host 0.0.0.0 --port 5173',
                build: 'vite build'
              },
              devDependencies: {
                '@sveltejs/vite-plugin-svelte': '^5.0.3',
                svelte: '^5.20.0',
                vite: '^6.2.0'
              }
            },
            null,
            2
          ) + '\n'
      },
      {
        path: 'vite.config.js',
        content:
          "import { defineConfig } from 'vite';\nimport { svelte } from '@sveltejs/vite-plugin-svelte';\n\nexport default defineConfig({\n  plugins: [svelte()],\n  server: { host: '0.0.0.0', port: 5173, allowedHosts: true }\n});\n"
      },
      {
        path: 'index.html',
        content:
          '<!doctype html>\n<html lang="en">\n  <head><meta charset="UTF-8" /><title>CodeOrbit Svelte 5</title></head>\n  <body><div id="app"></div><script type="module" src="/src/main.js"></script></body>\n</html>\n'
      },
      {
        path: 'src/main.js',
        content:
          "import { mount } from 'svelte';\nimport App from './App.svelte';\n\nmount(App, { target: document.getElementById('app') });\n"
      },
      {
        path: 'src/App.svelte',
        content:
          '<script>\n  let count = $state(0);\n</script>\n\n<main style="font-family: system-ui; padding: 2rem; background: #0b1120; color: #f8fafc; min-height: 100vh;">\n  <h1>Svelte 5 on CodeOrbit</h1>\n  <button onclick={() => count++} style="padding: 0.5rem 1rem; border-radius: 8px; border: 0; background: #ff3e00; color: white; font-weight: 600; cursor: pointer;">\n    Count: {count}\n  </button>\n</main>\n'
      }
    ]
  },
  {
    id: 'tailwind-html',
    name: 'HTML + CSS + Tailwind',
    language: 'html',
    category: 'web',
    runtime: 'browser',
    popular: true,
    badge: 'HTML',
    tags: ['html', 'css', 'tailwind', 'static', 'browser'],
    description: 'Instant browser preview with modern responsive HTML, CSS & JS.',
    templateVersion: 1,
    files: [
      {
        path: 'index.html',
        content:
          '<!doctype html>\n<html lang="en">\n<head>\n  <meta charset="UTF-8" />\n  <meta name="viewport" content="width=device-width, initial-scale=1.0" />\n  <title>CodeOrbit Web Starter</title>\n  <link rel="stylesheet" href="styles.css" />\n</head>\n<body>\n  <main class="card">\n    <span class="pill">CodeOrbit Preview</span>\n    <h1>Build Modern Web UIs</h1>\n    <p>Edit <code>index.html</code>, <code>styles.css</code>, or <code>app.js</code> and click Reload in Preview.</p>\n    <button id="counterBtn">Clicks: 0</button>\n  </main>\n  <script src="app.js"></script>\n</body>\n</html>\n'
      },
      {
        path: 'styles.css',
        content:
          '* { box-sizing: border-box; }\nbody { margin: 0; min-height: 100vh; display: grid; place-items: center; font-family: system-ui, sans-serif; background: radial-gradient(circle at top, #1e293b, #020617); color: #f8fafc; }\n.card { max-width: 480px; padding: 2rem; border-radius: 16px; border: 1px solid #334155; background: rgba(15, 23, 42, 0.85); }\n.pill { display: inline-block; padding: 4px 10px; border-radius: 999px; font-size: 12px; background: #0ea5e9; color: #020617; font-weight: 700; }\nbutton { margin-top: 1rem; padding: 0.6rem 1.2rem; border: 0; border-radius: 8px; background: #38bdf8; color: #020617; font-weight: 700; cursor: pointer; }\n'
      },
      {
        path: 'app.js',
        content:
          "let n = 0;\nconst btn = document.getElementById('counterBtn');\nbtn?.addEventListener('click', () => {\n  n += 1;\n  btn.textContent = `Clicks: ${n}`;\n  console.log('Button clicked:', n);\n});\n"
      }
    ]
  },

  // ===================== BACKEND & APIS =====================
  {
    id: 'express-api',
    name: 'Express.js API',
    language: 'javascript',
    category: 'backend',
    runtime: 'sandbox',
    popular: true,
    badge: 'NODE',
    tags: ['express', 'nodejs', 'rest', 'api', 'backend'],
    defaultPort: 3000,
    installCommand: 'npm install',
    devCommand: 'npm start',
    description: 'Node.js 24 + Express REST API server with live preview on port 3000.',
    templateVersion: 1,
    files: [
      {
        path: 'package.json',
        content:
          JSON.stringify(
            {
              name: 'codeorbit-express-api',
              private: true,
              version: '0.1.0',
              type: 'module',
              scripts: {
                start: 'node server.js',
                dev: 'node --watch server.js'
              },
              dependencies: {
                express: '^4.21.2'
              }
            },
            null,
            2
          ) + '\n'
      },
      {
        path: 'server.js',
        content:
          "import express from 'express';\n\nconst app = express();\napp.use(express.json());\n\napp.get('/', (_req, res) => {\n  res.json({ ok: true, message: 'Hello from CodeOrbit Express API!' });\n});\n\napp.get('/api/health', (_req, res) => {\n  res.json({ status: 'healthy', runtime: process.version });\n});\n\nconst port = Number(process.env.PORT || 3000);\napp.listen(port, '0.0.0.0', () => {\n  console.log(`Express API listening on http://0.0.0.0:${port}`);\n});\n"
      }
    ]
  },
  {
    id: 'node-ts-api',
    name: 'Node + TypeScript API',
    language: 'typescript',
    category: 'backend',
    runtime: 'sandbox',
    popular: false,
    badge: 'TS API',
    tags: ['typescript', 'nodejs', 'express', 'zod', 'backend'],
    defaultPort: 3000,
    installCommand: 'npm install',
    devCommand: 'npm run dev',
    description: 'Typed Express + Zod REST API executed with tsx on port 3000.',
    templateVersion: 1,
    files: [
      {
        path: 'package.json',
        content:
          JSON.stringify(
            {
              name: 'codeorbit-ts-api',
              private: true,
              version: '0.1.0',
              type: 'module',
              scripts: {
                dev: 'tsx watch src/server.ts',
                start: 'tsx src/server.ts'
              },
              dependencies: {
                express: '^4.21.2',
                zod: '^4.6.7'
              },
              devDependencies: {
                '@types/express': '^4.17.21',
                typescript: '^5.8.2'
              }
            },
            null,
            2
          ) + '\n'
      },
      {
        path: 'src/server.ts',
        content:
          "import express from 'express';\nimport { z } from 'zod';\n\nconst app = express();\napp.use(express.json());\n\nconst echoSchema = z.object({ message: z.string().min(1) });\n\napp.get('/', (_req, res) => {\n  res.json({ ok: true, service: 'codeorbit-ts-api' });\n});\n\napp.post('/api/echo', (req, res) => {\n  const parsed = echoSchema.safeParse(req.body);\n  if (!parsed.success) {\n    res.status(400).json({ ok: false, error: parsed.error.issues });\n    return;\n  }\n  res.json({ ok: true, echo: parsed.data.message });\n});\n\nconst port = Number(process.env.PORT || 3000);\napp.listen(port, '0.0.0.0', () => {\n  console.log(`TS API ready on http://0.0.0.0:${port}`);\n});\n"
      }
    ]
  },
  {
    id: 'python-fastapi',
    name: 'Python FastAPI',
    language: 'python',
    category: 'backend',
    runtime: 'sandbox',
    popular: true,
    badge: 'FASTAPI',
    tags: ['python', 'fastapi', 'uvicorn', 'api', 'backend'],
    defaultPort: 8000,
    installCommand: 'pip3 install -r requirements.txt',
    devCommand: 'python3 -m uvicorn main:app --host 0.0.0.0 --port 8000 --reload',
    description: 'Python 3.14 + FastAPI + Uvicorn with Swagger UI on port 8000.',
    templateVersion: 1,
    files: [
      {
        path: 'requirements.txt',
        content: 'fastapi>=0.115.0\nuvicorn>=0.34.0\n'
      },
      {
        path: 'main.py',
        content:
          'from fastapi import FastAPI\n\napp = FastAPI(title="CodeOrbit FastAPI")\n\n\n@app.get("/")\ndef read_root():\n    return {"ok": True, "message": "Hello from CodeOrbit FastAPI!", "docs": "/docs"}\n'
      },
      {
        path: 'README.md',
        content:
          '# Python FastAPI Starter\n\n1. Install packages: `pip3 install -r requirements.txt`\n2. Run in Background mode: `python3 -m uvicorn main:app --host 0.0.0.0 --port 8000 --reload`\n3. Open Preview `:8000` or `/docs` for Swagger UI.\n'
      }
    ]
  },
  {
    id: 'python-flask',
    name: 'Python Flask',
    language: 'python',
    category: 'backend',
    runtime: 'sandbox',
    popular: false,
    badge: 'FLASK',
    tags: ['python', 'flask', 'web', 'backend'],
    defaultPort: 8000,
    installCommand: 'pip3 install -r requirements.txt',
    devCommand: 'python3 app.py',
    description: 'Lightweight Python 3.14 + Flask web app on port 8000.',
    templateVersion: 1,
    files: [
      {
        path: 'requirements.txt',
        content: 'flask>=3.1.0\n'
      },
      {
        path: 'app.py',
        content:
          'from flask import Flask, jsonify\n\napp = Flask(__name__)\n\n\n@app.route("/")\ndef index():\n    return jsonify(ok=True, message="Hello from CodeOrbit Flask!")\n\n\nif __name__ == "__main__":\n    app.run(host="0.0.0.0", port=8000, debug=True)\n'
      }
    ]
  },

  // ===================== FULLSTACK =====================
  {
    id: 'mern-starter',
    name: 'Fullstack React + Express',
    language: 'javascript',
    category: 'fullstack',
    runtime: 'sandbox',
    popular: true,
    badge: 'FULLSTACK',
    tags: ['mern', 'fullstack', 'react', 'express', 'vite'],
    defaultPort: 5173,
    installCommand: 'npm install',
    devCommand: 'npm run dev',
    description: 'Combined React Vite frontend (:5173) + Express JSON API (:3000) workspace.',
    templateVersion: 1,
    files: [
      {
        path: 'package.json',
        content:
          JSON.stringify(
            {
              name: 'codeorbit-fullstack',
              private: true,
              version: '0.1.0',
              type: 'module',
              scripts: {
                dev: "sh -c 'node server/index.js & exec vite --host 0.0.0.0 --port 5173'",
                api: 'node server/index.js',
                build: 'vite build'
              },
              dependencies: {
                express: '^4.21.2',
                react: '^19.0.0',
                'react-dom': '^19.0.0'
              },
              devDependencies: {
                '@vitejs/plugin-react': '^4.3.4',
                vite: '^6.2.0'
              }
            },
            null,
            2
          ) + '\n'
      },
      {
        path: 'vite.config.js',
        content:
          "import { defineConfig } from 'vite';\nimport react from '@vitejs/plugin-react';\n\nexport default defineConfig({\n  plugins: [react()],\n  server: {\n    host: '0.0.0.0',\n    port: 5173,\n    allowedHosts: true,\n    proxy: { '/api': 'http://127.0.0.1:3000' }\n  }\n});\n"
      },
      {
        path: 'index.html',
        content:
          '<!doctype html>\n<html lang="en">\n  <head><meta charset="UTF-8" /><title>CodeOrbit Fullstack</title></head>\n  <body><div id="root"></div><script type="module" src="/src/main.jsx"></script></body>\n</html>\n'
      },
      {
        path: 'src/main.jsx',
        content:
          "import React from 'react';\nimport { createRoot } from 'react-dom/client';\nimport App from './App.jsx';\n\ncreateRoot(document.getElementById('root')).render(<App />);\n"
      },
      {
        path: 'src/App.jsx',
        content:
          "import React, { useEffect, useState } from 'react';\n\nexport default function App() {\n  const [status, setStatus] = useState('Click Fetch API after starting `npm run api`');\n  const load = () =>\n    fetch('/api/hello')\n      .then((r) => r.json())\n      .then((d) => setStatus(d.message))\n      .catch(() => setStatus('Start backend first: run `npm run api` in Background mode'));\n  useEffect(() => { load(); }, []);\n  return (\n    <main style={{ fontFamily: 'system-ui', padding: '2rem', background: '#0b1120', color: '#f8fafc', minHeight: '100vh' }}>\n      <h1>Fullstack React + Express</h1>\n      <p>{status}</p>\n      <button onClick={load} style={{ padding: '0.5rem 1rem', borderRadius: 8, border: 0, background: '#38bdf8', color: '#020617', fontWeight: 600 }}>Refresh API</button>\n    </main>\n  );\n}\n"
      },
      {
        path: 'server/index.js',
        content:
          "import express from 'express';\n\nconst app = express();\napp.get('/api/hello', (_req, res) => {\n  res.json({ ok: true, message: 'Live response from Express backend (:3000)!' });\n});\napp.listen(3000, '0.0.0.0', () => console.log('API running on :3000'));\n"
      }
    ]
  },

  // ===================== LANGUAGES & WEB =====================
  {
    id: 'blank-js',
    name: 'JavaScript',
    language: 'javascript',
    category: 'languages',
    runtime: 'sandbox',
    popular: true,
    badge: 'JS',
    tags: ['javascript', 'node', 'es2024'],
    description: 'Clean JavaScript entry file running on Node.js 24.',
    templateVersion: 1,
    files: [
      {
        path: 'index.js',
        content: "console.log('Hello from CodeOrbit!');\n"
      }
    ]
  },
  {
    id: 'node-starter',
    name: 'Node.js Utility',
    language: 'javascript',
    category: 'languages',
    runtime: 'sandbox',
    popular: false,
    badge: 'ESM',
    tags: ['nodejs', 'javascript', 'modules'],
    description: 'Multi-file JavaScript workspace with helper module and README.',
    templateVersion: 1,
    files: [
      {
        path: 'src/index.js',
        content: "import { greet } from './greet.js';\n\nconsole.log(greet('CodeOrbit'));\n"
      },
      {
        path: 'src/greet.js',
        content: 'export function greet(name) {\n  return `Welcome to ${name}!`;\n}\n'
      },
      {
        path: 'README.md',
        content: '# Node.js Starter\n\nRun `src/index.js` in CodeOrbit.\n'
      }
    ]
  },
  {
    id: 'python-starter',
    name: 'Python 3',
    language: 'python',
    category: 'languages',
    runtime: 'sandbox',
    popular: true,
    badge: 'PY',
    tags: ['python', 'python3', 'scripting', 'dsa'],
    description: 'Python 3.14 workspace with pip3 & uv ready in Terminal.',
    templateVersion: 1,
    files: [
      {
        path: 'main.py',
        content:
          'def solve():\n    print("Hello from CodeOrbit Python!")\n\nif __name__ == "__main__":\n    solve()\n'
      }
    ]
  },
  {
    id: 'java-starter',
    name: 'Java 21',
    language: 'java',
    category: 'languages',
    runtime: 'sandbox',
    popular: false,
    badge: 'JAVA',
    tags: ['java', 'openjdk', 'jvm', 'dsa'],
    description: 'Java 21 OpenJDK Main class ready for instant compile & run.',
    templateVersion: 1,
    files: [
      {
        path: 'Main.java',
        content:
          'public class Main {\n    public static void main(String[] args) {\n        System.out.println("Hello from CodeOrbit Java!");\n    }\n}\n'
      }
    ]
  },
  {
    id: 'cpp-starter',
    name: 'C++ 17',
    language: 'cpp',
    category: 'languages',
    runtime: 'sandbox',
    popular: false,
    badge: 'C++',
    tags: ['cpp', 'gcc', 'systems', 'dsa'],
    description: 'Modern C++17 workspace compiled with GCC 15 (`g++ -O2`).',
    templateVersion: 1,
    files: [
      {
        path: 'main.cpp',
        content:
          '#include <iostream>\n\nint main() {\n    std::cout << "Hello from CodeOrbit C++!" << std::endl;\n    return 0;\n}\n'
      }
    ]
  },
  {
    id: 'web-html-css-js',
    name: 'HTML + CSS + JS',
    language: 'html',
    category: 'web',
    runtime: 'browser',
    popular: false,
    badge: 'WEB',
    tags: ['html', 'css', 'javascript', 'static'],
    description: 'Clean static HTML/CSS/JS starter for isolated live preview.',
    templateVersion: 1,
    files: [
      {
        path: 'index.html',
        content:
          '<!doctype html>\n<html lang="en">\n<head>\n  <meta charset="UTF-8" />\n  <title>CodeOrbit Web</title>\n  <link rel="stylesheet" href="styles.css" />\n</head>\n<body>\n  <h1>Hello CodeOrbit</h1>\n  <script src="app.js"></script>\n</body>\n</html>\n'
      },
      {
        path: 'styles.css',
        content: 'body {\n  font-family: system-ui, sans-serif;\n  padding: 2rem;\n}\n'
      },
      {
        path: 'app.js',
        content: "console.log('Static preview script loaded');\n"
      }
    ]
  }
];

export function getTemplateById(id: TemplateId): ProjectTemplateDefinition | undefined {
  return PROJECT_TEMPLATES.find((t) => t.id === id);
}

export function listTemplateSummaries(): ProjectTemplateSummary[] {
  return PROJECT_TEMPLATES.map((t) => ({
    id: t.id,
    name: t.name,
    language: t.language,
    category: t.category,
    runtime: t.runtime,
    popular: t.popular,
    badge: t.badge,
    tags: [...t.tags],
    ...(t.defaultPort !== undefined ? { defaultPort: t.defaultPort } : {}),
    ...(t.installCommand ? { installCommand: t.installCommand } : {}),
    ...(t.devCommand ? { devCommand: t.devCommand } : {}),
    description: t.description,
    templateVersion: t.templateVersion,
    fileCount: t.files.length
  }));
}
