import type { LanguageLimitsDto, MvpLanguageId } from '@codeorbit/shared';

export interface LanguageRuntimeSpec {
  id: MvpLanguageId;
  displayName: string;
  image: string;
  runtimeVersion: string;
  extensions: readonly string[];
  defaultEntryFile: string;
  defaultLimits: LanguageLimitsDto;
  smokeCode: string;
  expectedSmokeOutput: string;
  buildShellCommand: (entryFilePosix: string, javaMainClass?: string) => string;
}

/**
 * Normalizes paths across Windows/Linux host boundaries to strict POSIX inside Linux containers (EC-160).
 */
export function toPosixWorkspacePath(rawPath: string): string {
  return rawPath.replace(/\\/g, '/').replace(/^\/+/, '');
}

/**
 * Extracts Java `public class <Name>` to match filename & provide helpful compiler hints (EC-096).
 */
export function detectJavaMainClass(
  files: Array<{ path: string; content: string }>,
  entryFile: string
): { mainClass: string; mismatchHint: string | null } {
  const posixEntry = toPosixWorkspacePath(entryFile);
  const entryDoc = files.find((f) => toPosixWorkspacePath(f.path) === posixEntry);
  const baseName =
    posixEntry
      .split('/')
      .pop()
      ?.replace(/\.java$/i, '') ?? 'Main';

  if (!entryDoc) {
    return { mainClass: baseName, mismatchHint: null };
  }

  const publicClassMatch = entryDoc.content.match(/\bpublic\s+class\s+([A-Za-z_$][A-Za-z0-9_$]*)/);
  if (publicClassMatch?.[1]) {
    const declared = publicClassMatch[1];
    if (declared !== baseName) {
      return {
        mainClass: declared,
        mismatchHint: `Java public class "${declared}" must be declared in "${declared}.java" (currently in "${posixEntry}").`
      };
    }
    return { mainClass: declared, mismatchHint: null };
  }

  const anyClassMatch = entryDoc.content.match(/\bclass\s+([A-Za-z_$][A-Za-z0-9_$]*)/);
  return { mainClass: anyClassMatch?.[1] ?? baseName, mismatchHint: null };
}

/**
 * Per-language limits enforce Conflict C10 (Java JVM receives 512MB + -Xmx384m headroom).
 */
export const LANGUAGE_SPECS: Record<MvpLanguageId, LanguageRuntimeSpec> = {
  javascript: {
    id: 'javascript',
    displayName: 'JavaScript (Node.js)',
    image: 'node:22-alpine',
    runtimeVersion: 'Node.js 22',
    extensions: ['.js', '.mjs', '.cjs'],
    defaultEntryFile: 'index.js',
    defaultLimits: { timeoutSec: 10, memoryMb: 256, outputKb: 64, pidsLimit: 64, cpus: 1 },
    smokeCode: 'console.log(10 + 10);\n',
    expectedSmokeOutput: '20',
    buildShellCommand: (entry) => `node "/workspace/${entry}"`
  },
  python: {
    id: 'python',
    displayName: 'Python 3',
    image: 'python:3.12-alpine',
    runtimeVersion: 'Python 3.12',
    extensions: ['.py'],
    defaultEntryFile: 'main.py',
    defaultLimits: { timeoutSec: 10, memoryMb: 256, outputKb: 64, pidsLimit: 64, cpus: 1 },
    smokeCode: 'print(10 + 10)\n',
    expectedSmokeOutput: '20',
    buildShellCommand: (entry) => `python3 -I "/workspace/${entry}"`
  },
  java: {
    id: 'java',
    displayName: 'Java 21 (OpenJDK)',
    image: 'eclipse-temurin:21-jdk-alpine',
    runtimeVersion: 'OpenJDK 21',
    extensions: ['.java'],
    defaultEntryFile: 'Main.java',
    defaultLimits: { timeoutSec: 10, memoryMb: 512, outputKb: 64, pidsLimit: 96, cpus: 1 },
    smokeCode:
      'public class Main { public static void main(String[] a) { System.out.println(10 + 10); } }\n',
    expectedSmokeOutput: '20',
    buildShellCommand: (entry, mainClass = 'Main') =>
      `javac -d /tmp/out "/workspace/${entry}" && java -Xmx384m -cp /tmp/out "${mainClass}"`
  },
  cpp: {
    id: 'cpp',
    displayName: 'C++ 17 (GCC)',
    image: 'gcc:14-bookworm',
    runtimeVersion: 'GCC 14 (C++17)',
    extensions: ['.cpp', '.cc', '.cxx'],
    defaultEntryFile: 'main.cpp',
    defaultLimits: { timeoutSec: 10, memoryMb: 256, outputKb: 64, pidsLimit: 64, cpus: 1 },
    smokeCode: '#include <iostream>\nint main(){ std::cout << (10 + 10) << "\\n"; return 0; }\n',
    expectedSmokeOutput: '20',
    buildShellCommand: (entry) =>
      `g++ -std=c++17 -O2 -pipe "/workspace/${entry}" -o /tmp/a.out && /tmp/a.out`
  }
};

export const LANGUAGE_SPEC_LIST = Object.values(LANGUAGE_SPECS);
