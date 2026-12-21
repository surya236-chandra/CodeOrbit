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
