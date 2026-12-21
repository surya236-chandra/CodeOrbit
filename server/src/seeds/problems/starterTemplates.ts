import type { MvpLanguageId } from '@codeorbit/shared';

export function buildStandardStarterCode(signatureNote: string): Record<MvpLanguageId, string> {
  return {
    javascript: [
      `// ${signatureNote}`,
      `import fs from 'node:fs';`,
      ``,
      `function solve(rawInput) {`,
      `  const lines = rawInput.trim().split(/\\r?\\n/);`,
      `  // Write your solution and return the output string`,
      `  return lines.length > 0 ? '' : '';`,
      `}`,
      ``,
      `const input = fs.readFileSync(0, 'utf8');`,
      `process.stdout.write(String(solve(input)) + '\\n');`,
      ``
    ].join('\n'),
    python: [
      `# ${signatureNote}`,
      `import sys`,
      ``,
      `def solve(raw_input: str) -> str:`,
      `    lines = raw_input.strip().splitlines()`,
      `    # Write your solution and return the output string`,
      `    return "" if lines else ""`,
      ``,
      `if __name__ == "__main__":`,
      `    print(solve(sys.stdin.read()))`,
      ``
    ].join('\n'),
    java: [
      `// ${signatureNote}`,
      `import java.io.*;`,
      `import java.util.*;`,
      ``,
      `public class Main {`,
      `    public static void main(String[] args) throws Exception {`,
      `        BufferedReader br = new BufferedReader(new InputStreamReader(System.in));`,
      `        StringBuilder sb = new StringBuilder();`,
      `        String line;`,
      `        while ((line = br.readLine()) != null) {`,
      `            sb.append(line).append('\\n');`,
      `        }`,
      `        // Write your solution and print the answer`,
      `        System.out.println("");`,
      `    }`,
      `}`,
      ``
    ].join('\n'),
    cpp: [
      `// ${signatureNote}`,
      `#include <bits/stdc++.h>`,
      `using namespace std;`,
      ``,
      `int main() {`,
      `    ios::sync_with_stdio(false);`,
      `    cin.tie(nullptr);`,
      `    // Read from cin and print your answer to cout`,
      `    return 0;`,
      `}`,
      ``
    ].join('\n')
  };
}
