import type { ProjectLanguage, ProjectTemplateSummary, TemplateId } from '@codeorbit/shared';

export interface ProjectTemplateDefinition {
  id: TemplateId;
  name: string;
  language: ProjectLanguage;
  description: string;
  templateVersion: number;
  files: Array<{ path: string; content: string }>;
}

/**
 * Versioned starter project templates (EC-078: existing projects keep their snapshot
 * and never auto-mutate if seed templates evolve).
 */
export const PROJECT_TEMPLATES: readonly ProjectTemplateDefinition[] = [
  {
    id: 'blank-js',
    name: 'JavaScript Starter',
    language: 'javascript',
    description: 'Clean JavaScript entry file ready to run.',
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
    name: 'Python 3 Starter',
    language: 'python',
    description: 'Python workspace with main script and sample input.',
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
    name: 'Java Starter',
    language: 'java',
    description: 'Java Main class ready for compilation and execution.',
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
    name: 'C++ Starter',
    language: 'cpp',
    description: 'Modern C++17 entry file.',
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
    name: 'Static HTML / CSS / JS',
    language: 'html',
    description: 'Static web project ready for Phase 5 isolated live preview.',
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
  },
  {
    id: 'react-vite',
    name: 'React + Vite + TypeScript',
    language: 'typescript',
    description:
      'Modern React 19 + Vite workspace ready for npm install & live dev server in Terminal.',
    templateVersion: 1,
    files: [
      {
        path: 'package.json',
        content:
          JSON.stringify(
            {
              name: 'codeorbit-react-vite',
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
          "import React from 'react';\nimport { createRoot } from 'react-dom/client';\nimport App from './App.jsx';\n\ncreateRoot(document.getElementById('root')).render(<App />);\n"
      },
      {
        path: 'src/App.jsx',
        content:
          "import React, { useState } from 'react';\n\nexport default function App() {\n  const [count, setCount] = useState(0);\n  return (\n    <main style={{ fontFamily: 'system-ui', padding: '2rem', background: '#0b1120', color: '#f8fafc', minHeight: '100vh' }}>\n      <h1>Hello from CodeOrbit React + Vite!</h1>\n      <p>Run <code>npm install</code> then start <code>npm run dev</code> in Terminal (Background mode).</p>\n      <button onClick={() => setCount((c) => c + 1)} style={{ padding: '0.5rem 1rem', cursor: 'pointer' }}>\n        Clicked {count} times\n      </button>\n    </main>\n  );\n}\n"
      }
    ]
  },
  {
    id: 'express-api',
    name: 'Express.js REST API',
    language: 'javascript',
    description: 'Node.js + Express backend starter with npm packages and port 3000 live preview.',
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
                start: 'node server.js'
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
          "import express from 'express';\n\nconst app = express();\napp.use(express.json());\n\napp.get('/', (_req, res) => {\n  res.json({ ok: true, message: 'Hello from CodeOrbit Express API!' });\n});\n\nconst port = Number(process.env.PORT || 3000);\napp.listen(port, '0.0.0.0', () => {\n  console.log(`Express API listening on http://0.0.0.0:${port}`);\n});\n"
      }
    ]
  },
  {
    id: 'python-fastapi',
    name: 'Python FastAPI Starter',
    language: 'python',
    description: 'Python 3 + FastAPI + Uvicorn web API ready for pip install in Terminal.',
    templateVersion: 1,
    files: [
      {
        path: 'requirements.txt',
        content: 'fastapi>=0.115.0\nuvicorn>=0.34.0\n'
      },
      {
        path: 'main.py',
        content:
          'from fastapi import FastAPI\n\napp = FastAPI(title="CodeOrbit FastAPI")\n\n\n@app.get("/")\ndef read_root():\n    return {"ok": True, "message": "Hello from CodeOrbit FastAPI!"}\n'
      },
      {
        path: 'README.md',
        content:
          '# Python FastAPI Starter\n\nIn Terminal:\n```bash\npip3 install -r requirements.txt\n```\nThen run in Background mode:\n```bash\npython3 -m uvicorn main:app --host 0.0.0.0 --port 8000\n```\n'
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
    description: t.description,
    templateVersion: t.templateVersion,
    fileCount: t.files.length
  }));
}
