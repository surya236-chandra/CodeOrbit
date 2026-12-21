export interface SecretFinding {
  path: string;
  line: number;
  ruleId: string;
  description: string;
  maskedPreview: string;
}

interface SecretPattern {
  ruleId: string;
  description: string;
  regex: RegExp;
}

const SECRET_PATTERNS: readonly SecretPattern[] = [
  {
    ruleId: 'aws-access-key',
    description: 'AWS Access Key ID',
    regex: /\b(AKIA[0-9A-Z]{16})\b/g
  },
  {
    ruleId: 'github-token',
    description: 'GitHub Personal Access or OAuth Token',
    regex: /\b((?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/g
  },
  {
    ruleId: 'private-key-pem',
    description: 'Private Key PEM Block',
    regex: /(-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----)/g
  },
  {
    ruleId: 'jwt-token',
    description: 'JSON Web Token (JWT)',
    regex: /\b(eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,})\b/g
  },
  {
    ruleId: 'provider-api-key',
    description: 'Third-party Live API Key',
    regex:
      /\b(sk-(?:proj-)?[A-Za-z0-9]{20,}|sk_live_[A-Za-z0-9]{16,}|xox[baprs]-[A-Za-z0-9-]{12,})\b/g
  },
  {
    ruleId: 'credential-uri',
    description: 'Database or Cache URI with Embedded Password',
    regex:
      /\b((?:mongodb(?:\+srv)?|redis|rediss|postgres(?:ql)?|mysql):\/\/[^:\s/'"]+:[^@\s/'"]{6,}@[^\s'"]+)/gi
  }
];

const GENERIC_ASSIGNMENT_REGEX =
  /\b(?:api[_-]?key|secret[_-]?key|auth[_-]?token|access[_-]?token|private[_-]?key|password)\b\s*[:=]\s*['"`]([^'"`\s]{16,})['"`]/gi;

export function calculateShannonEntropy(value: string): number {
  if (value.length === 0) return 0;
  const freq = new Map<string, number>();
  for (const ch of value) {
    freq.set(ch, (freq.get(ch) ?? 0) + 1);
  }
  let entropy = 0;
  for (const count of freq.values()) {
    const p = count / value.length;
    entropy -= p * Math.log2(p);
  }
  return entropy;
}

export function maskSecretValue(raw: string): string {
  if (raw.length <= 8) return '********';
  return `${raw.slice(0, 4)}****${raw.slice(-4)}`;
}

/**
 * Scans source text for leaked credentials using regex rules + Shannon entropy (EC-032 / TC-SEC-P5-03).
 * Always returns masked previews — never raw secret strings.
 */
export function scanTextForSecrets(filePath: string, content: string): SecretFinding[] {
  const findings: SecretFinding[] = [];
  const seen = new Set<string>();
  const lines = content.split(/\r?\n/);

  for (let lineIdx = 0; lineIdx < lines.length; lineIdx += 1) {
    const lineText = lines[lineIdx] ?? '';
    const lineNum = lineIdx + 1;

    for (const pattern of SECRET_PATTERNS) {
      pattern.regex.lastIndex = 0;
      let match = pattern.regex.exec(lineText);
      while (match !== null) {
        const raw = match[1] ?? match[0];
        const key = `${lineNum}:${pattern.ruleId}:${raw.slice(0, 8)}`;
        if (!seen.has(key)) {
          seen.add(key);
          findings.push({
            path: filePath,
            line: lineNum,
            ruleId: pattern.ruleId,
            description: pattern.description,
            maskedPreview: maskSecretValue(raw)
          });
        }
        match = pattern.regex.exec(lineText);
      }
    }

    GENERIC_ASSIGNMENT_REGEX.lastIndex = 0;
    let genericMatch = GENERIC_ASSIGNMENT_REGEX.exec(lineText);
    while (genericMatch !== null) {
      const candidate = genericMatch[1] ?? '';
      const isPlaceholder = /^(example|placeholder|changeme|your_|replace_|test_)/i.test(candidate);
      if (!isPlaceholder && calculateShannonEntropy(candidate) >= 3.3) {
        const key = `${lineNum}:high-entropy:${candidate.slice(0, 8)}`;
        if (!seen.has(key)) {
          seen.add(key);
          findings.push({
            path: filePath,
            line: lineNum,
            ruleId: 'high-entropy-secret',
            description: 'High-entropy hardcoded secret assignment',
            maskedPreview: maskSecretValue(candidate)
          });
        }
      }
      genericMatch = GENERIC_ASSIGNMENT_REGEX.exec(lineText);
    }
  }

  return findings;
}

export function scanFilesForSecrets(
  files: Array<{ path: string; content: string }>
): SecretFinding[] {
  const all: SecretFinding[] = [];
  for (const file of files) {
    all.push(...scanTextForSecrets(file.path, file.content));
  }
  return all;
}
