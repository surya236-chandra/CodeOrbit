import type { AiContextSummaryDto } from '../schemas/goalsAi.js';
import { type SecretFinding, scanTextForSecrets } from './secretScanner.js';

const SENSITIVE_FILE_PATTERNS: readonly RegExp[] = [
  /(^|\/)\.env(\..+)?$/i,
  /\.(pem|key|p12|pfx|jks)$/i,
  /(^|\/)id_(rsa|ed25519|ecdsa)(\.pub)?$/i,
  /(^|\/)(credentials|secrets?|service[-_]?account)\.(json|ya?ml|toml|txt|ini)$/i
];

const DANGEROUS_SHELL_PATTERN =
  /\b(rm\s+-rf|sudo\s+|curl\s+[^|\n]+\|\s*(?:sh|bash)|chmod\s+777|mkfs\.|dd\s+if=|:\(\)\s*\{)/i;

export function isSensitiveFilePath(filePath: string): boolean {
  const normalized = filePath.replace(/\\/g, '/').trim();
  return SENSITIVE_FILE_PATTERNS.some((re) => re.test(normalized));
}

export function findSensitiveContextFiles(paths: readonly string[]): string[] {
  return paths.filter((p) => isSensitiveFilePath(p));
}

/**
 * Redacts raw credentials/API keys pasted into AI chat before storage or upstream send (EC-130).
 */
export function redactSecretsInChatText(text: string): {
  redactedText: string;
  redactedCount: number;
  findings: SecretFinding[];
} {
  const findings = scanTextForSecrets('chat-message', text);
  if (findings.length === 0) {
    return { redactedText: text, redactedCount: 0, findings: [] };
  }

  let redacted = text;
  // Redact concrete high-risk token formats while preserving readability
  const replacements: Array<[RegExp, string]> = [
    [/\bAKIA[0-9A-Z]{16}\b/g, '[REDACTED:aws-access-key]'],
    [/\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/g, '[REDACTED:github-token]'],
    [/\bgithub_pat_[A-Za-z0-9_]{20,}\b/g, '[REDACTED:github-token]'],
    [
      /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]+PRIVATE KEY-----|$)/g,
      '[REDACTED:private-key-pem]'
    ],
    [
      /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g,
      '[REDACTED:jwt-token]'
    ],
    [
      /\b(?:sk-(?:proj-)?[A-Za-z0-9]{20,}|sk_live_[A-Za-z0-9]{16,}|xox[baprs]-[A-Za-z0-9-]{12,})\b/g,
      '[REDACTED:provider-api-key]'
    ],
    [
      /\b(?:mongodb(?:\+srv)?|redis|rediss|postgres(?:ql)?|mysql):\/\/[^:\s/'"]+:[^@\s/'"]{6,}@[^\s'"]+/gi,
      '[REDACTED:credential-uri]'
    ]
  ];

  for (const [regex, marker] of replacements) {
    redacted = redacted.replace(regex, marker);
  }

  return {
    redactedText: redacted,
    redactedCount: findings.length,
    findings
  };
}

export interface SafeContextBuildInput {
  selectedCode?: string;
  activeFile?: { path: string; content: string };
  openFiles?: Array<{ path: string; content: string }>;
  maxChars?: number;
}

/**
 * Allow-listed, priority-truncated AI context builder (EC-036, EC-126, EC-129):
 * - Priority order: selection > activeFile > openFiles
 * - Wraps untrusted user code strictly inside delimited `<USER_CODE_DATA>` blocks (prompt-injection defense)
 * - Never includes hidden DSA TestCases or server secrets by construction
 */
export function buildSafeAiContext(input: SafeContextBuildInput): {
  contextBlock: string;
  summary: AiContextSummaryDto;
} {
  const maxChars = input.maxChars ?? 12_000;
  const sections: string[] = [];
  const includedFiles: string[] = [];
  let includedSelection = false;
  let truncated = false;
  let usedChars = 0;

  const pushChunk = (header: string, body: string): boolean => {
    const remaining = maxChars - usedChars;
    if (remaining <= 64) {
      truncated = true;
      return false;
    }
    const cleanBody = body.replace(/<\/USER_CODE_DATA>/gi, '&lt;/USER_CODE_DATA&gt;');
    const full = `<USER_CODE_DATA ${header}>\n${cleanBody}\n</USER_CODE_DATA>`;
    if (full.length <= remaining) {
      sections.push(full);
      usedChars += full.length;
      return true;
    }
    const allowedBody = Math.max(0, remaining - header.length - 64);
    const sliced = `<USER_CODE_DATA ${header} truncated="true">\n${cleanBody.slice(0, allowedBody)}\n...[context truncated]\n</USER_CODE_DATA>`;
    sections.push(sliced);
    usedChars += sliced.length;
    truncated = true;
    return false;
  };

  if (input.selectedCode && input.selectedCode.trim().length > 0) {
    includedSelection = true;
    pushChunk('kind="selection"', input.selectedCode);
  }

  if (input.activeFile) {
    includedFiles.push(input.activeFile.path);
    pushChunk(`kind="active-file" path="${input.activeFile.path}"`, input.activeFile.content);
  }

  for (const openFile of input.openFiles ?? []) {
    if (input.activeFile && openFile.path === input.activeFile.path) continue;
    const fits = pushChunk(`kind="open-tab" path="${openFile.path}"`, openFile.content);
    includedFiles.push(openFile.path);
    if (!fits) break;
  }

  return {
    contextBlock: sections.join('\n\n'),
    summary: {
      includedFiles,
      includedSelection,
      truncated,
      totalChars: usedChars
    }
  };
}

/**
 * Rejects hallucinated file paths not belonging to the active project before offering diff apply (TC-AH-P6-02 / EC-037).
 */
export function validateProposedFilePaths(
  proposedPaths: readonly string[],
  projectFilePaths: readonly string[]
): { validPaths: string[]; rejectedPaths: string[] } {
  const existingLower = new Set(projectFilePaths.map((p) => p.toLowerCase()));
  const validPaths: string[] = [];
  const rejectedPaths: string[] = [];

  for (const p of proposedPaths) {
    if (existingLower.has(p.toLowerCase())) {
      validPaths.push(p);
    } else {
      rejectedPaths.push(p);
    }
  }

  return { validPaths, rejectedPaths };
}

export function containsDangerousShellCommand(text: string): boolean {
  return DANGEROUS_SHELL_PATTERN.test(text);
}
