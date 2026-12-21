import type {
  CheckerMode,
  DsaDifficulty,
  DsaTopic,
  MvpLanguageId,
  ProblemHintDto
} from '@codeorbit/shared';
import { BEGINNER_REALWORLD_PROBLEMS } from './beginnerCatalog.js';
import { buildStandardStarterCode } from './starterTemplates.js';

export interface SeedTestCase {
  input: string;
  expectedOutput: string;
  hidden: boolean;
  explanation?: string;
  weight?: number;
}

export interface SeedProblemDefinition {
  slug: string;
  title: string;
  topic: DsaTopic;
  difficulty: DsaDifficulty;
  statement: string;
  constraints: string[];
  starterCode: Record<MvpLanguageId, string>;
  hints: ProblemHintDto[];
  editorial: string;
  license: string;
  timeLimitSec: number;
  memoryLimitMb: number;
  stopOnFirstFail: boolean;
  checker: {
    mode: CheckerMode;
    floatTolerance?: number;
    specialCheckerCode?: string;
  };
  testCases: SeedTestCase[];
}

const LICENSE = 'CC-BY-4.0 (CodeOrbit Original)';

function makeHints(nudge: string, approach: string, pseudo: string): ProblemHintDto[] {
  return [
    { level: 1, title: 'Nudge', text: nudge },
    { level: 2, title: 'Approach', text: approach },
    { level: 3, title: 'Pseudo-code Outline', text: pseudo }
  ];
}

// Special sandboxed checker for any-valid-pair problem (validates indices & target sum)
const PAIR_INDICES_SPECIAL_CHECKER = `
import fs from 'node:fs';
const payload = JSON.parse(fs.readFileSync(0, 'utf8'));
const inputLines = payload.input.trim().split(/\\r?\\n/);
const [n, target] = inputLines[0].trim().split(/\\s+/).map(Number);
const nums = inputLines[1].trim().split(/\\s+/).map(Number);
const actual = payload.actual.trim();
if (payload.expected.trim() === 'NONE') {
  process.exit(actual === 'NONE' ? 0 : 1);
}
const parts = actual.split(/\\s+/).map(Number);
if (parts.length !== 2 || !Number.isInteger(parts[0]) || !Number.isInteger(parts[1])) {
  process.exit(1);
}
const [i, j] = parts;
if (i < 0 || j < 0 || i >= n || j >= n || i === j) process.exit(1);
process.exit(nums[i] + nums[j] === target ? 0 : 1);
`.trim();

/**
 * 48 original, CC-BY-4.0 licensed DSA & real-world problems spanning 15 topics
 * (including 12 approachable real-world beginner challenges) and 3 difficulty tiers.
 * Every problem has >= 2 visible samples and >= 2 hidden tests.
 */
const INTERVIEW_DSA_PROBLEMS: readonly SeedProblemDefinition[] = [
  // ======================== EASY (12) ========================
  {
    slug: 'orbit-pair-target',
    title: 'Orbit Pair Target',
    topic: 'hashing',
    difficulty: 'easy',
    statement:
      'Given an array of N integers and a target sum T, output any two distinct 0-based indices `i j` whose elements sum to T. If no such pair exists, output `NONE`.',
    constraints: ['2 <= N <= 100,000', '-10^9 <= A[i], T <= 10^9'],
    starterCode: buildStandardStarterCode(
      'Line 1: N T | Line 2: N integers -> print "i j" or NONE'
    ),
    hints: makeHints(
      'Can you remember numbers you have already seen as you scan once?',
      'Store value -> index in a hash map; for each x check whether (T - x) is already present.',
      'map = {}; for i, x in enumerate(A): if (T - x) in map: return map[T - x], i; map[x] = i; return NONE'
    ),
    editorial:
      'Maintain a single-pass hash table mapping each seen value to its index. Checking the complement `T - A[i]` yields O(N) time and O(N) space. Multiple valid index pairs are verified by the sandboxed special checker.',
    license: LICENSE,
    timeLimitSec: 5,
    memoryLimitMb: 256,
    stopOnFirstFail: true,
    checker: { mode: 'special', specialCheckerCode: PAIR_INDICES_SPECIAL_CHECKER },
    testCases: [
      { input: '4 9\n2 7 11 15\n', expectedOutput: '0 1', hidden: false, explanation: '2 + 7 = 9' },
      {
        input: '3 10\n1 2 3\n',
        expectedOutput: 'NONE',
        hidden: false,
        explanation: 'No pair sums to 10'
      },
      { input: '5 0\n-3 4 3 90 -4\n', expectedOutput: '0 2', hidden: true },
      { input: '4 6\n3 3 1 5\n', expectedOutput: '0 1', hidden: true }
    ]
  },
  {
    slug: 'balanced-signal-brackets',
    title: 'Balanced Signal Brackets',
    topic: 'stack',
    difficulty: 'easy',
    statement:
      'A telemetry packet contains only bracket characters `()[]{}`. Print `VALID` if every opening bracket is closed by the same type in proper nested order, otherwise print `INVALID`.',
    constraints: ['1 <= |S| <= 100,000', 'Characters are strictly from ()[]{}'],
    starterCode: buildStandardStarterCode('Line 1: bracket string -> print VALID or INVALID'),
    hints: makeHints(
      'Which bracket must be closed first when brackets are nested?',
      'Push opening brackets onto a stack; on each closing bracket pop and verify a matching pair.',
      'stack = []; for ch in S: if open push; else if stack empty or mismatch return INVALID; return VALID if stack empty'
    ),
    editorial: 'A LIFO stack validates nested delimiters in O(N) time and O(N) worst-case space.',
    license: LICENSE,
    timeLimitSec: 5,
    memoryLimitMb: 256,
    stopOnFirstFail: true,
    checker: { mode: 'exact' },
    testCases: [
      {
        input: '({[]})\n',
        expectedOutput: 'VALID',
        hidden: false,
        explanation: 'All brackets nest cleanly'
      },
      {
        input: '([)]\n',
        expectedOutput: 'INVALID',
        hidden: false,
        explanation: 'Crossed nesting is invalid'
      },
      { input: '(((\n', expectedOutput: 'INVALID', hidden: true },
      { input: '()[]{}([])\n', expectedOutput: 'VALID', hidden: true }
    ]
  },
  {
    slug: 'prefix-elevation-peak',
    title: 'Prefix Elevation Peak',
    topic: 'arrays',
    difficulty: 'easy',
    statement:
      'A rover starts at altitude 0 and receives N altitude deltas. Output the highest altitude reached at any point (including the starting altitude 0).',
    constraints: ['1 <= N <= 100,000', '-10^4 <= delta[i] <= 10^4'],
    starterCode: buildStandardStarterCode('Line 1: N | Line 2: N deltas -> print max altitude'),
    hints: makeHints(
      'Do you need to keep all prefix sums or just the current running altitude?',
      'Track `current` and `best`, both initialized to 0, updating both on each delta.',
      'cur = 0; best = 0; for d in deltas: cur += d; best = max(best, cur); print(best)'
    ),
    editorial:
      'A single running-sum pass computes the maximum prefix altitude in O(N) time and O(1) extra space.',
    license: LICENSE,
    timeLimitSec: 5,
    memoryLimitMb: 256,
    stopOnFirstFail: true,
    checker: { mode: 'exact' },
    testCases: [
      {
        input: '5\n-5 1 5 0 -7\n',
        expectedOutput: '1',
        hidden: false,
        explanation: 'Altitudes: 0, -5, -4, 1, 1, -6'
      },
      {
        input: '3\n-2 -3 -1\n',
        expectedOutput: '0',
        hidden: false,
        explanation: 'Start altitude 0 is highest'
      },
      { input: '4\n4 3 -2 5\n', expectedOutput: '10', hidden: true },
      { input: '1\n0\n', expectedOutput: '0', hidden: true }
    ]
  },
  {
    slug: 'mirror-phrase-check',
    title: 'Mirror Phrase Check',
    topic: 'two-pointers',
    difficulty: 'easy',
    statement:
      'Given a single line string S, ignore all non-alphanumeric characters and letter case. Print `YES` if the filtered characters read the same forward and backward, otherwise `NO`.',
    constraints: ['1 <= |S| <= 200,000'],
    starterCode: buildStandardStarterCode('Line 1: string S -> print YES or NO'),
    hints: makeHints(
      'Advance pointers from both ends while skipping punctuation and spaces.',
      'Compare lowercase alphanumeric characters at `left` and `right` until `left >= right`.',
      'l=0, r=len-1; while l<r: skip non-alnum; if lower(s[l])!=lower(s[r]) return NO; l++; r--; return YES'
    ),
    editorial:
      'Two inward-moving pointers check palindrome equivalence in O(N) time and O(1) auxiliary space.',
    license: LICENSE,
    timeLimitSec: 5,
    memoryLimitMb: 256,
    stopOnFirstFail: true,
    checker: { mode: 'exact' },
    testCases: [
      {
        input: 'Orbit, ti-bro!\n',
        expectedOutput: 'YES',
        hidden: false,
        explanation: 'Filtered: orbittibro'
      },
      { input: 'CodeOrbit 2026\n', expectedOutput: 'NO', hidden: false },
      { input: '   !!!   \n', expectedOutput: 'YES', hidden: true },
      { input: 'A1b2B1a\n', expectedOutput: 'YES', hidden: true }
    ]
  },
  {
    slug: 'single-beacon-id',
    title: 'Single Beacon ID',
    topic: 'math',
    difficulty: 'easy',
    statement:
      'Every satellite beacon ID appears exactly twice in the log except one unique ID that appears once. Output the unique ID.',
    constraints: ['1 <= N <= 100,001 (N is odd)', '-10^9 <= ID[i] <= 10^9'],
    starterCode: buildStandardStarterCode('Line 1: N | Line 2: N integers -> print unique ID'),
    hints: makeHints(
      'What happens when you XOR a number with itself?',
      'Bitwise XOR cancels out every duplicate pair (`x ^ x == 0`) leaving only the unique number.',
      'ans = 0; for x in A: ans ^= x; print(ans)'
    ),
    editorial:
      'Bitwise XOR is commutative and associative; folding XOR over the array takes O(N) time and O(1) space.',
    license: LICENSE,
    timeLimitSec: 5,
    memoryLimitMb: 256,
    stopOnFirstFail: true,
    checker: { mode: 'exact' },
    testCases: [
      { input: '5\n4 1 2 1 2\n', expectedOutput: '4', hidden: false },
      { input: '1\n99\n', expectedOutput: '99', hidden: false },
      { input: '7\n-5 8 -5 12 8 12 -99\n', expectedOutput: '-99', hidden: true },
      { input: '3\n0 7 0\n', expectedOutput: '7', hidden: true }
    ]
  },
  {
    slug: 'sorted-insert-slot',
    title: 'Sorted Insert Slot',
    topic: 'binary-search',
    difficulty: 'easy',
    statement:
      'Given a strictly increasing array of N integers and a query value X, output the 0-based index of X if present, or the 0-based index where X would be inserted to keep the array sorted.',
    constraints: ['1 <= N <= 200,000', '-10^9 <= A[i], X <= 10^9'],
    starterCode: buildStandardStarterCode('Line 1: N X | Line 2: sorted N ints -> print index'),
    hints: makeHints(
      'A linear scan works, but can you locate the first element >= X in O(log N)?',
      'Use lower-bound binary search on `[0, N]`.',
      'lo=0, hi=N; while lo<hi: mid=(lo+hi)//2; if A[mid]<X: lo=mid+1 else hi=mid; print(lo)'
    ),
    editorial:
      'Standard lower-bound binary search finds the insertion slot in O(log N) time and O(1) space.',
    license: LICENSE,
    timeLimitSec: 5,
    memoryLimitMb: 256,
    stopOnFirstFail: true,
    checker: { mode: 'exact' },
    testCases: [
      { input: '4 5\n1 3 5 6\n', expectedOutput: '2', hidden: false },
      { input: '4 2\n1 3 5 6\n', expectedOutput: '1', hidden: false },
      { input: '4 7\n1 3 5 6\n', expectedOutput: '4', hidden: true },
      { input: '4 -5\n1 3 5 6\n', expectedOutput: '0', hidden: true }
    ]
  },
  {
    slug: 'run-length-telemetry',
    title: 'Run-Length Telemetry',
    topic: 'strings',
    difficulty: 'easy',
    statement:
      'Compress a lowercase ASCII string S by replacing every consecutive run of character c of length k with `c` followed by `k` (even when k = 1). Output the compressed string.',
    constraints: ['1 <= |S| <= 100,000', 'S contains lowercase English letters a-z'],
    starterCode: buildStandardStarterCode(
      'Line 1: lowercase string S -> print run-length encoding'
    ),
    hints: makeHints(
      'Scan from left to right while counting consecutive identical characters.',
      'Whenever the character changes (or the string ends), append `char + count` to an output buffer.',
      'i=0; while i<n: j=i; while j<n and s[j]==s[i]: j++; out.push(s[i]+(j-i)); i=j'
    ),
    editorial: 'Two-index run grouping runs in O(N) time and O(N) output space.',
    license: LICENSE,
    timeLimitSec: 5,
    memoryLimitMb: 256,
    stopOnFirstFail: true,
    checker: { mode: 'exact' },
    testCases: [
      { input: 'aaabbc\n', expectedOutput: 'a3b2c1', hidden: false },
      { input: 'z\n', expectedOutput: 'z1', hidden: false },
      { input: 'ababa\n', expectedOutput: 'a1b1a1b1a1', hidden: true },
      { input: 'xxxxxxxxxx\n', expectedOutput: 'x10', hidden: true }
    ]
  },
  {
    slug: 'max-window-average',
    title: 'Max Window Average',
    topic: 'sliding-window',
    difficulty: 'easy',
    statement:
      'Given N sensor readings and a window length K, find the maximum arithmetic average of any contiguous subarray of length K. Print the answer with at least 6 decimal places (judged within 1e-5 float tolerance).',
    constraints: ['1 <= K <= N <= 100,000', '-10^5 <= A[i] <= 10^5'],
    starterCode: buildStandardStarterCode('Line 1: N K | Line 2: N integers -> print max average'),
    hints: makeHints(
      'Notice that the maximum average of fixed length K is just the maximum sum divided by K.',
      'Maintain a fixed-size sliding window sum: add the entering element and subtract the leaving element.',
      'win=sum(A[0..K-1]); best=win; for i=K..N-1: win += A[i]-A[i-K]; best=max(best,win); print(best/K)'
    ),
    editorial:
      'A fixed-width sliding window computes the maximum sum in O(N) time and O(1) space; divide by K at the end.',
    license: LICENSE,
    timeLimitSec: 5,
    memoryLimitMb: 256,
    stopOnFirstFail: true,
    checker: { mode: 'float', floatTolerance: 1e-5 },
    testCases: [
      { input: '6 4\n1 12 -5 -6 50 3\n', expectedOutput: '12.750000', hidden: false },
      { input: '3 3\n1 2 4\n', expectedOutput: '2.333333', hidden: false },
      { input: '4 2\n-10 -4 -2 -8\n', expectedOutput: '-3.000000', hidden: true },
      { input: '5 1\n-5 -2 -9 -1 -4\n', expectedOutput: '-1.000000', hidden: true }
    ]
  },
  {
    slug: 'merge-sorted-ledgers',
    title: 'Merge Sorted Ledgers',
    topic: 'linked-list',
    difficulty: 'easy',
    statement:
      'You are given two non-decreasing sequences of lengths N and M (representing two sorted singly linked lists). Output the merged non-decreasing sequence separated by single spaces.',
    constraints: ['0 <= N, M <= 100,000', 'N + M >= 1', '-10^9 <= values <= 10^9'],
    starterCode: buildStandardStarterCode(
      'Line 1: N M | Line 2: N ints (blank if 0) | Line 3: M ints'
    ),
    hints: makeHints(
      'Compare the current head elements of both lists and advance whichever is smaller.',
      'Append any remaining tail elements once one list reaches its end.',
      'i=0,j=0; while i<N and j<M: push smaller; append leftovers'
    ),
    editorial: 'Classic two-pointer merge runs in O(N + M) time and O(N + M) output space.',
    license: LICENSE,
    timeLimitSec: 5,
    memoryLimitMb: 256,
    stopOnFirstFail: true,
    checker: { mode: 'exact' },
    testCases: [
      { input: '3 3\n1 3 5\n2 4 6\n', expectedOutput: '1 2 3 4 5 6', hidden: false },
      { input: '0 2\n\n-3 10\n', expectedOutput: '-3 10', hidden: false },
      { input: '2 2\n5 5\n5 5\n', expectedOutput: '5 5 5 5', hidden: true },
      { input: '3 1\n10 20 30\n5\n', expectedOutput: '5 10 20 30', hidden: true }
    ]
  },
  {
    slug: 'stairway-hop-ways',
    title: 'Stairway Hop Ways',
    topic: 'dp',
    difficulty: 'easy',
    statement:
      'A robotic probe climbs N steps and can hop either 1 or 2 steps at a time. Output the number of distinct ways to reach step N, modulo 1,000,000,007.',
    constraints: ['1 <= N <= 100,000'],
    starterCode: buildStandardStarterCode('Line 1: integer N -> print ways mod 1000000007'),
    hints: makeHints(
      'How can you arrive at step `i`? Only from `i-1` or `i-2`.',
      'This forms the recurrence `dp[i] = (dp[i-1] + dp[i-2]) % MOD` with `dp[1]=1, dp[2]=2`.',
      'a=1, b=2; for i=3..N: a, b = b, (a+b)%MOD'
    ),
    editorial:
      'Bottom-up rolling DP computes the Fibonacci recurrence in O(N) time and O(1) space.',
    license: LICENSE,
    timeLimitSec: 5,
    memoryLimitMb: 256,
    stopOnFirstFail: true,
    checker: { mode: 'exact' },
    testCases: [
      { input: '3\n', expectedOutput: '3', hidden: false },
      { input: '5\n', expectedOutput: '8', hidden: false },
      { input: '1\n', expectedOutput: '1', hidden: true },
      { input: '45\n', expectedOutput: '836311896', hidden: true }
    ]
  },
  {
    slug: 'binary-tree-depth-from-array',
    title: 'Binary Tree Maximum Depth',
    topic: 'trees',
    difficulty: 'easy',
    statement:
      'A binary tree is given in level-order array form of N tokens where each token is either an integer node value or `null`. Output the maximum depth (number of nodes along the longest root-to-leaf path).',
    constraints: ['0 <= N <= 100,000'],
    starterCode: buildStandardStarterCode(
      'Line 1: N | Line 2: N tokens (int or null) -> print depth'
    ),
    hints: makeHints(
      'Reconstruct the tree using a queue in level order (standard BFS deserialization).',
      'Track each node’s depth as `parentDepth + 1` while linking left and right children.',
      'if N==0 or tokens[0]=="null" return 0; q=[(0,1)]; consume children pairwise; track maxDepth'
    ),
    editorial:
      'Queue-based level-order reconstruction tracks node depths in one pass: O(N) time and O(N) space.',
    license: LICENSE,
    timeLimitSec: 5,
    memoryLimitMb: 256,
    stopOnFirstFail: true,
    checker: { mode: 'exact' },
    testCases: [
      { input: '7\n3 9 20 null null 15 7\n', expectedOutput: '3', hidden: false },
      { input: '1\n42\n', expectedOutput: '1', hidden: false },
      { input: '0\n\n', expectedOutput: '0', hidden: true },
      { input: '7\n1 null 2 null 3 null 4\n', expectedOutput: '4', hidden: true }
    ]
  },
  {
    slug: 'greedy-coin-bundles',
    title: 'Greedy Energy Capsules',
    topic: 'greedy',
    difficulty: 'easy',
    statement:
      'You have N solar cells with power ratings A[i] and need at least total power P using the minimum number of cells. Output the minimum count of cells, or `-1` if even all cells together are less than P.',
    constraints: ['1 <= N <= 100,000', '1 <= A[i] <= 10^9', '1 <= P <= 10^14'],
    starterCode: buildStandardStarterCode(
      'Line 1: N P | Line 2: N integers -> print min cells or -1'
    ),
    hints: makeHints(
      'To minimize the count of cells, which ratings should you pick first?',
      'Sort descending and accumulate until the running sum >= P.',
      'sort desc(A); sum=0; for i,x: sum+=x; if sum>=P return i+1; return -1'
    ),
    editorial:
      'Sorting descending and greedily choosing the largest cells is optimal by an exchange argument: O(N log N) time.',
    license: LICENSE,
    timeLimitSec: 5,
    memoryLimitMb: 256,
    stopOnFirstFail: true,
    checker: { mode: 'exact' },
    testCases: [
      {
        input: '4 10\n3 6 2 5\n',
        expectedOutput: '2',
        hidden: false,
        explanation: '6 + 5 = 11 >= 10'
      },
      { input: '3 20\n4 5 6\n', expectedOutput: '-1', hidden: false },
      { input: '5 1\n1 1 1 1 1\n', expectedOutput: '1', hidden: true },
      {
        input: '3 3000000000\n1000000000 1000000000 1000000000\n',
        expectedOutput: '3',
        hidden: true
      }
    ]
  },

  // ======================== MEDIUM (14) ========================
  {
    slug: 'subarray-sum-matches',
    title: 'Subarray Sum Matches',
    topic: 'hashing',
    difficulty: 'medium',
    statement:
      'Given an integer array A of length N (which may contain negative numbers) and an integer K, count how many contiguous subarrays have sum exactly equal to K.',
    constraints: ['1 <= N <= 100,000', '-10^4 <= A[i] <= 10^4', '-10^9 <= K <= 10^9'],
    starterCode: buildStandardStarterCode(
      'Line 1: N K | Line 2: N integers -> print subarray count'
    ),
    hints: makeHints(
      'A subarray `(l..r)` has sum `prefix[r] - prefix[l-1] = K`.',
      'Maintain a frequency map of prefix sums seen so far (initialized with `{0: 1}`).',
      'freq={0:1}; pref=0; ans=0; for x in A: pref+=x; ans+=freq[pref-K]||0; freq[pref]++'
    ),
    editorial:
      'Prefix-sum hashing counts all matching contiguous subarrays in O(N) time and O(N) space, even with negative elements.',
    license: LICENSE,
    timeLimitSec: 5,
    memoryLimitMb: 256,
    stopOnFirstFail: true,
    checker: { mode: 'exact' },
    testCases: [
      { input: '3 2\n1 1 1\n', expectedOutput: '2', hidden: false },
      { input: '3 3\n1 2 3\n', expectedOutput: '2', hidden: false },
      { input: '5 0\n1 -1 1 -1 0\n', expectedOutput: '7', hidden: true },
      { input: '4 -2\n-1 -1 1 -1\n', expectedOutput: '2', hidden: true }
    ]
  },
  {
    slug: 'longest-unique-window',
    title: 'Longest Unique Telemetry Span',
    topic: 'sliding-window',
    difficulty: 'medium',
    statement:
      'Given a string S of printable ASCII characters, output the length of the longest contiguous substring containing all distinct characters.',
    constraints: ['0 <= |S| <= 100,000'],
    starterCode: buildStandardStarterCode('Line 1: string S -> print max unique substring length'),
    hints: makeHints(
      'Expand the right pointer and shrink the left pointer whenever a character repeats.',
      'Track each character’s most recent index so `left = max(left, lastSeen[c] + 1)`.',
      'last={}; l=0; best=0; for r,c: if c in last: l=max(l,last[c]+1); last[c]=r; best=max(best,r-l+1)'
    ),
    editorial:
      'A variable sliding window with last-seen index map solves this in O(N) time and O(min(N, alphabet)) space.',
    license: LICENSE,
    timeLimitSec: 5,
    memoryLimitMb: 256,
    stopOnFirstFail: true,
    checker: { mode: 'exact' },
    testCases: [
      { input: 'abcabcbb\n', expectedOutput: '3', hidden: false },
      { input: 'bbbb\n', expectedOutput: '1', hidden: false },
      { input: 'pwwkew\n', expectedOutput: '3', hidden: true },
      { input: 'abcdef\n', expectedOutput: '6', hidden: true }
    ]
  },
  {
    slug: 'group-anagram-signatures',
    title: 'Group Anagram Signatures',
    topic: 'strings',
    difficulty: 'medium',
    statement:
      'Given N lowercase words, group words that are anagrams of each other. Sort words alphabetically within each group and print one group per line (space-separated). Lines may appear in any order.',
    constraints: ['1 <= N <= 20,000', '1 <= word length <= 30'],
    starterCode: buildStandardStarterCode(
      'Line 1: N | Next N lines: word -> print one sorted group per line'
    ),
    hints: makeHints(
      'What canonical key do two anagram words share?',
      'Sort each word’s characters (or use a 26-letter frequency signature) as a hash map key.',
      'groups=Map(); for w: key=sortChars(w); groups[key].push(w); for g: print(sort(g).join(" "))'
    ),
    editorial:
      'Grouping by canonical sorted signature runs in O(N * L log L) time; the judge uses `unordered-lines` mode so group line order is flexible.',
    license: LICENSE,
    timeLimitSec: 5,
    memoryLimitMb: 256,
    stopOnFirstFail: true,
    checker: { mode: 'unordered-lines' },
    testCases: [
      {
        input: '6\neat\ntea\ntan\nate\nnat\nbat\n',
        expectedOutput: 'ate eat tea\nnat tan\nbat',
        hidden: false
      },
      { input: '2\nab\nba\n', expectedOutput: 'ab ba', hidden: false },
      { input: '3\ncode\norbit\ntibro\n', expectedOutput: 'code\norbit tibro', hidden: true },
      { input: '1\nsolo\n', expectedOutput: 'solo', hidden: true }
    ]
  },
  {
    slug: 'next-warmer-reading',
    title: 'Next Warmer Reading',
    topic: 'stack',
    difficulty: 'medium',
    statement:
      'Given N daily temperature readings, for each day `i` output how many days you must wait until a strictly warmer temperature (or `0` if none occurs later).',
    constraints: ['1 <= N <= 100,000', '-100 <= T[i] <= 200'],
    starterCode: buildStandardStarterCode('Line 1: N | Line 2: N temps -> print N wait counts'),
    hints: makeHints(
      'Keep indices of unresolved days whose temperatures decrease as you go up the stack.',
      'When a warmer day arrives, pop all cooler indices from the monotonic decreasing stack and record `i - idx`.',
      'ans=[0]*N; st=[]; for i,t: while st and T[st[-1]]<t: j=st.pop(); ans[j]=i-j; st.push(i)'
    ),
    editorial:
      'A monotonic decreasing stack resolves every element at most once for O(N) time and O(N) space.',
    license: LICENSE,
    timeLimitSec: 5,
    memoryLimitMb: 256,
    stopOnFirstFail: true,
    checker: { mode: 'exact' },
    testCases: [
      { input: '8\n73 74 75 71 69 72 76 73\n', expectedOutput: '1 1 4 2 1 1 0 0', hidden: false },
      { input: '3\n30 40 50\n', expectedOutput: '1 1 0', hidden: false },
      { input: '4\n90 80 70 60\n', expectedOutput: '0 0 0 0', hidden: true },
      { input: '3\n50 50 51\n', expectedOutput: '2 1 0', hidden: true }
    ]
  },
  {
    slug: 'merge-mission-intervals',
    title: 'Merge Mission Intervals',
    topic: 'arrays',
    difficulty: 'medium',
    statement:
      'Given N closed time intervals `[start, end]`, merge all overlapping or touching intervals and output the merged intervals sorted by start time, one `start end` per line.',
    constraints: ['1 <= N <= 100,000', '0 <= start <= end <= 10^9'],
    starterCode: buildStandardStarterCode(
      'Line 1: N | Next N lines: start end -> print merged lines'
    ),
    hints: makeHints(
      'Sort intervals by start time first so overlapping intervals become adjacent.',
      'Extend the last merged interval’s end when `next.start <= last.end`; otherwise start a new interval.',
      'sort by start; merged=[iv[0]]; for s,e: if s<=merged[-1].e: merged[-1].e=max(...,e) else push'
    ),
    editorial:
      'Sorting by start coordinate followed by a single linear sweep runs in O(N log N) time.',
    license: LICENSE,
    timeLimitSec: 5,
    memoryLimitMb: 256,
    stopOnFirstFail: true,
    checker: { mode: 'exact' },
    testCases: [
      { input: '4\n1 3\n2 6\n8 10\n15 18\n', expectedOutput: '1 6\n8 10\n15 18', hidden: false },
      { input: '2\n1 4\n4 5\n', expectedOutput: '1 5', hidden: false },
      { input: '3\n5 10\n1 12\n2 3\n', expectedOutput: '1 12', hidden: true },
      { input: '1\n7 7\n', expectedOutput: '7 7', hidden: true }
    ]
  },
  {
    slug: 'kth-largest-signal',
    title: 'K-th Largest Signal',
    topic: 'heaps',
    difficulty: 'medium',
    statement:
      'Given an unsorted array of N integers and an integer K (1 <= K <= N), output the K-th largest element in the array (counting duplicates).',
    constraints: ['1 <= K <= N <= 100,000', '-10^9 <= A[i] <= 10^9'],
    starterCode: buildStandardStarterCode('Line 1: N K | Line 2: N integers -> print K-th largest'),
    hints: makeHints(
      'A min-heap of size K keeps the K largest numbers seen so far.',
      'Or use Quickselect (average O(N)) / sort descending (O(N log N)).',
      'minHeap; for x in A: push x; if size>K pop; return top'
    ),
    editorial: 'Maintaining a bounded min-heap of size K takes O(N log K) time and O(K) space.',
    license: LICENSE,
    timeLimitSec: 5,
    memoryLimitMb: 256,
    stopOnFirstFail: true,
    checker: { mode: 'exact' },
    testCases: [
      { input: '6 2\n3 2 1 5 6 4\n', expectedOutput: '5', hidden: false },
      { input: '9 4\n3 2 3 1 2 4 5 5 6\n', expectedOutput: '4', hidden: false },
      { input: '4 4\n-1 -5 -2 -3\n', expectedOutput: '-5', hidden: true },
      { input: '1 1\n77\n', expectedOutput: '77', hidden: true }
    ]
  },
  {
    slug: 'rotated-array-lookup',
    title: 'Rotated Array Lookup',
    topic: 'binary-search',
    difficulty: 'medium',
    statement:
      'A strictly increasing array of N distinct integers was rotated left at an unknown pivot. Given target X, output its 0-based index or `-1` if absent.',
    constraints: ['1 <= N <= 100,000', '-10^9 <= A[i], X <= 10^9'],
    starterCode: buildStandardStarterCode(
      'Line 1: N X | Line 2: rotated array -> print index or -1'
    ),
    hints: makeHints(
      'At every midpoint `mid`, at least one of `[lo..mid]` or `[mid..hi]` is guaranteed sorted.',
      'Check if `X` lies inside the sorted half; discard the other half.',
      'while lo<=hi: mid=(lo+hi)//2; if A[mid]==X return mid; if A[lo]<=A[mid]: ... else: ...'
    ),
    editorial:
      'Modified binary search eliminates half the search space each iteration for O(log N) time.',
    license: LICENSE,
    timeLimitSec: 5,
    memoryLimitMb: 256,
    stopOnFirstFail: true,
    checker: { mode: 'exact' },
    testCases: [
      { input: '7 0\n4 5 6 7 0 1 2\n', expectedOutput: '4', hidden: false },
      { input: '7 3\n4 5 6 7 0 1 2\n', expectedOutput: '-1', hidden: false },
      { input: '1 5\n5\n', expectedOutput: '0', hidden: true },
      { input: '2 1\n3 1\n', expectedOutput: '1', hidden: true }
    ]
  },
  {
    slug: 'three-zero-triplets-count',
    title: 'Zero-Sum Distinct Triplets',
    topic: 'two-pointers',
    difficulty: 'medium',
    statement:
      'Given N integers, output the count of unique value triplets `(a <= b <= c)` formed by three distinct indices such that `a + b + c == 0`.',
    constraints: ['3 <= N <= 2,000', '-10^5 <= A[i] <= 10^5'],
    starterCode: buildStandardStarterCode(
      'Line 1: N | Line 2: N integers -> print unique triplet count'
    ),
    hints: makeHints(
      'Sort the array so duplicates sit side by side and two-pointer search works.',
      'Fix index `i`, skip duplicate `A[i]`, then sweep `l = i+1` and `r = N-1` skipping duplicate matches.',
      'sort(A); for i: skip dup; l=i+1, r=N-1; while l<r: sum=A[i]+A[l]+A[r]; adjust & skip dups'
    ),
    editorial: 'Sorting + nested two-pointer sweep achieves O(N^2) time and O(1) extra space.',
    license: LICENSE,
    timeLimitSec: 5,
    memoryLimitMb: 256,
    stopOnFirstFail: true,
    checker: { mode: 'exact' },
    testCases: [
      {
        input: '6\n-1 0 1 2 -1 -4\n',
        expectedOutput: '2',
        hidden: false,
        explanation: '(-1,-1,2) and (-1,0,1)'
      },
      { input: '3\n0 1 1\n', expectedOutput: '0', hidden: false },
      { input: '4\n0 0 0 0\n', expectedOutput: '1', hidden: true },
      { input: '5\n-2 0 1 1 2\n', expectedOutput: '2', hidden: true }
    ]
  },
  {
    slug: 'course-schedule-cycle',
    title: 'Module Dependency Order Check',
    topic: 'graphs',
    difficulty: 'medium',
    statement:
      'There are N modules labeled `0..N-1` and M directed prerequisite edges `u v` meaning `u` must finish before `v`. Output `POSSIBLE` if all modules can be completed without a circular dependency, otherwise `CYCLE`.',
    constraints: ['1 <= N <= 50,000', '0 <= M <= 100,000'],
    starterCode: buildStandardStarterCode(
      'Line 1: N M | Next M lines: u v -> print POSSIBLE or CYCLE'
    ),
    hints: makeHints(
      'A directed graph can be ordered iff it has no directed cycle (DAG).',
      'Use Kahn’s algorithm: enqueue all nodes with in-degree 0 and peel edges via BFS.',
      'while queue: u=pop; visited++; for v in adj[u]: indeg[v]--; if indeg[v]==0 push v; return visited==N'
    ),
    editorial:
      'Kahn’s BFS topological sort runs in O(N + M) time and detects cycles whenever fewer than N nodes are visited.',
    license: LICENSE,
    timeLimitSec: 5,
    memoryLimitMb: 256,
    stopOnFirstFail: true,
    checker: { mode: 'exact' },
    testCases: [
      { input: '3 2\n0 1\n1 2\n', expectedOutput: 'POSSIBLE', hidden: false },
      { input: '2 2\n0 1\n1 0\n', expectedOutput: 'CYCLE', hidden: false },
      { input: '4 0\n', expectedOutput: 'POSSIBLE', hidden: true },
      { input: '4 4\n0 1\n1 2\n2 3\n3 1\n', expectedOutput: 'CYCLE', hidden: true }
    ]
  },
  {
    slug: 'grid-island-clusters',
    title: 'Orbital Debris Clusters',
    topic: 'graphs',
    difficulty: 'medium',
    statement:
      'Given an R x C grid of `0` (empty) and `1` (debris), count the number of 4-directionally connected clusters of `1`s.',
    constraints: ['1 <= R, C <= 300'],
    starterCode: buildStandardStarterCode(
      'Line 1: R C | Next R lines: C chars (0/1) -> print cluster count'
    ),
    hints: makeHints(
      'Each time you encounter an unvisited `1`, explore all connected `1`s.',
      'Use iterative BFS/DFS to mark visited cells and avoid recursion stack limits on large grids.',
      'for r,c: if grid[r][c]=="1": count++; bfs_flood_fill(r,c)'
    ),
    editorial:
      'Iterative BFS flood-fill visits every cell at most once in O(R * C) time and O(R * C) worst-case queue space.',
    license: LICENSE,
    timeLimitSec: 5,
    memoryLimitMb: 256,
    stopOnFirstFail: true,
    checker: { mode: 'exact' },
    testCases: [
      { input: '3 4\n1100\n1100\n0011\n', expectedOutput: '2', hidden: false },
      { input: '2 2\n00\n00\n', expectedOutput: '0', hidden: false },
      { input: '3 3\n101\n010\n101\n', expectedOutput: '5', hidden: true },
      { input: '1 5\n11111\n', expectedOutput: '1', hidden: true }
    ]
  },
  {
    slug: 'minimum-coin-bundle',
    title: 'Minimum Coin Change',
    topic: 'dp',
    difficulty: 'medium',
    statement:
      'Given N positive coin denominations (unlimited supply of each) and a target amount S, output the fewest coins needed to make exactly S, or `-1` if impossible.',
    constraints: ['1 <= N <= 50', '0 <= S <= 20,000', '1 <= coin[i] <= 20,000'],
    starterCode: buildStandardStarterCode('Line 1: N S | Line 2: N coins -> print min coins or -1'),
    hints: makeHints(
      'Greedy fails for denominations like `{1, 3, 4}` with target `6`.',
      'Let `dp[x]` be the minimum coins to sum to `x`, initialized to infinity except `dp[0] = 0`.',
      'for x=1..S: for c in coins: if x>=c: dp[x]=min(dp[x], dp[x-c]+1)'
    ),
    editorial: 'Unbounded knapsack bottom-up DP runs in O(N * S) time and O(S) space.',
    license: LICENSE,
    timeLimitSec: 5,
    memoryLimitMb: 256,
    stopOnFirstFail: true,
    checker: { mode: 'exact' },
    testCases: [
      { input: '3 11\n1 2 5\n', expectedOutput: '3', hidden: false, explanation: '5 + 5 + 1' },
      { input: '1 3\n2\n', expectedOutput: '-1', hidden: false },
      { input: '3 6\n1 3 4\n', expectedOutput: '2', hidden: true },
      { input: '2 0\n5 10\n', expectedOutput: '0', hidden: true }
    ]
  },
  {
    slug: 'longest-increasing-subseq',
    title: 'Longest Rising Sequence',
    topic: 'dp',
    difficulty: 'medium',
    statement:
      'Given an array of N integers, output the length of the longest strictly increasing subsequence.',
    constraints: ['1 <= N <= 100,000', '-10^9 <= A[i] <= 10^9'],
    starterCode: buildStandardStarterCode('Line 1: N | Line 2: N integers -> print LIS length'),
    hints: makeHints(
      'O(N^2) DP is too slow for N = 100,000.',
      'Maintain an array `tails` where `tails[k]` is the smallest ending value of an increasing subsequence of length `k+1`, updating via lower-bound binary search.',
      'tails=[]; for x in A: pos=lower_bound(tails, x); if pos==len push x else tails[pos]=x; print(len(tails))'
    ),
    editorial:
      'Patience-sorting tails array with binary search computes LIS length in O(N log N) time and O(N) space.',
    license: LICENSE,
    timeLimitSec: 5,
    memoryLimitMb: 256,
    stopOnFirstFail: true,
    checker: { mode: 'exact' },
    testCases: [
      { input: '8\n10 9 2 5 3 7 101 18\n', expectedOutput: '4', hidden: false },
      { input: '5\n7 7 7 7 7\n', expectedOutput: '1', hidden: false },
      { input: '6\n0 1 0 3 2 3\n', expectedOutput: '4', hidden: true },
      { input: '4\n4 3 2 1\n', expectedOutput: '1', hidden: true }
    ]
  },
  {
    slug: 'bst-validation-check',
    title: 'Validate Binary Search Tree',
    topic: 'trees',
    difficulty: 'medium',
    statement:
      'Given a binary tree in level-order array form (`N` tokens of integer or `null`), print `VALID` if it satisfies the strict Binary Search Tree invariant (left subtree keys < node < right subtree keys), else `INVALID`.',
    constraints: ['1 <= N <= 100,000', '-10^9 <= val <= 10^9'],
    starterCode: buildStandardStarterCode('Line 1: N | Line 2: N tokens -> print VALID or INVALID'),
    hints: makeHints(
      'Checking only immediate children is insufficient — every node in the left subtree must stay below all ancestor upper bounds.',
      'Pass `(minBound, maxBound)` bounds down iteratively with a stack, or verify in-order traversal is strictly increasing.',
      'stack=[(root, -inf, +inf)]; while stack: check lo < val < hi; push children with tightened bounds'
    ),
    editorial:
      'Iterative DFS propagating `(lo, hi)` bounds checks all nodes in O(N) time and O(N) space.',
    license: LICENSE,
    timeLimitSec: 5,
    memoryLimitMb: 256,
    stopOnFirstFail: true,
    checker: { mode: 'exact' },
    testCases: [
      { input: '3\n2 1 3\n', expectedOutput: 'VALID', hidden: false },
      { input: '7\n5 1 4 null null 3 6\n', expectedOutput: 'INVALID', hidden: false },
      { input: '7\n5 4 6 null null 3 7\n', expectedOutput: 'INVALID', hidden: true },
      { input: '3\n2 2 3\n', expectedOutput: 'INVALID', hidden: true }
    ]
  },
  {
    slug: 'non-overlapping-slots',
    title: 'Maximum Non-Overlapping Tasks',
    topic: 'greedy',
    difficulty: 'medium',
    statement:
      'Given N half-open task intervals `[start, end)`, select the maximum number of pairwise non-overlapping tasks (touching endpoints `end1 == start2` do not overlap). Output the maximum count.',
    constraints: ['1 <= N <= 100,000', '-10^9 <= start < end <= 10^9'],
    starterCode: buildStandardStarterCode('Line 1: N | Next N lines: start end -> print max count'),
    hints: makeHints(
      'Choosing the earliest-starting task can block many short tasks.',
      'Sort tasks by earliest finish time `end` and greedily accept any task with `start >= lastEnd`.',
      'sort by end; count=0; last=-inf; for s,e: if s>=last: count++; last=e'
    ),
    editorial: 'Earliest-finish-time interval scheduling is provably optimal in O(N log N) time.',
    license: LICENSE,
    timeLimitSec: 5,
    memoryLimitMb: 256,
    stopOnFirstFail: true,
    checker: { mode: 'exact' },
    testCases: [
      { input: '4\n1 2\n2 3\n3 4\n1 3\n', expectedOutput: '3', hidden: false },
      { input: '3\n1 10\n2 3\n4 5\n', expectedOutput: '2', hidden: false },
      { input: '3\n1 2\n1 2\n1 2\n', expectedOutput: '1', hidden: true },
      { input: '2\n-5 -2\n-2 0\n', expectedOutput: '2', hidden: true }
    ]
  },
  {
    slug: 'reverse-k-blocks-list',
    title: 'Reverse List in K-Blocks',
    topic: 'linked-list',
    difficulty: 'medium',
    statement:
      'Given a linked list of N integers and an integer K, reverse every full contiguous block of K nodes in place, leaving any trailing block of length < K unchanged. Output the resulting sequence.',
    constraints: ['1 <= K <= N <= 100,000'],
    starterCode: buildStandardStarterCode(
      'Line 1: N K | Line 2: N integers -> print resulting list'
    ),
    hints: makeHints(
      'Only reverse a block when at least K nodes remain.',
      'Advance in steps of K; reverse `[i, i+K-1]` whenever `i + K <= N`.',
      'for i=0; i+K<=N; i+=K: reverse(A, i, i+K-1)'
    ),
    editorial:
      'Block-wise pointer reversal touches each node O(1) times: O(N) time and O(1) auxiliary space.',
    license: LICENSE,
    timeLimitSec: 5,
    memoryLimitMb: 256,
    stopOnFirstFail: true,
    checker: { mode: 'exact' },
    testCases: [
      { input: '5 2\n1 2 3 4 5\n', expectedOutput: '2 1 4 3 5', hidden: false },
      { input: '5 3\n1 2 3 4 5\n', expectedOutput: '3 2 1 4 5', hidden: false },
      { input: '4 4\n10 20 30 40\n', expectedOutput: '40 30 20 10', hidden: true },
      { input: '3 1\n9 8 7\n', expectedOutput: '9 8 7', hidden: true }
    ]
  },
  {
    slug: 'fast-modular-power',
    title: 'Fast Modular Exponent',
    topic: 'math',
    difficulty: 'medium',
    statement:
      'Given three non-negative integers `base`, `exp`, and `mod` (`mod >= 1`), compute `(base^exp) % mod` using binary exponentiation.',
    constraints: ['0 <= base, exp <= 10^15', '1 <= mod <= 10^9'],
    starterCode: buildStandardStarterCode('Line 1: base exp mod -> print (base^exp) % mod'),
    hints: makeHints(
      'Repeated multiplication is O(exp), which times out for 10^15.',
      'Square the base and halve the exponent at each step (`O(log exp)`), using 64-bit BigInt/long long arithmetic.',
      'res=1%mod; b=base%mod; while e>0: if e&1: res=(res*b)%mod; b=(b*b)%mod; e>>=1'
    ),
    editorial:
      'Exponentiation by squaring evaluates large modular powers in O(log exp) time and O(1) space.',
    license: LICENSE,
    timeLimitSec: 5,
    memoryLimitMb: 256,
    stopOnFirstFail: true,
    checker: { mode: 'exact' },
    testCases: [
      { input: '2 10 1000\n', expectedOutput: '24', hidden: false },
      { input: '3 0 7\n', expectedOutput: '1', hidden: false },
      { input: '5 1000000000 1000000007\n', expectedOutput: '551314658', hidden: true },
      { input: '123 456 1\n', expectedOutput: '0', hidden: true }
    ]
  },

  // ======================== HARD (6) ========================
  {
    slug: 'sliding-window-maximums',
    title: 'Sliding Window Maximums',
    topic: 'sliding-window',
    difficulty: 'hard',
    statement:
      'Given N integers and window size K, output the maximum value inside every contiguous window of length K from left to right.',
    constraints: ['1 <= K <= N <= 100,000', '-10^9 <= A[i] <= 10^9'],
    starterCode: buildStandardStarterCode('Line 1: N K | Line 2: N ints -> print N-K+1 maximums'),
    hints: makeHints(
      'Elements smaller than a newer element inside the same window can never become the maximum.',
      'Maintain a monotonic decreasing deque of indices: pop out-of-window indices from front and smaller values from back.',
      'dq=[]; for i,x: pop front if <=i-K; pop back while A[back]<=x; push i; if i>=K-1 emit A[dq[0]]'
    ),
    editorial:
      'A monotonic deque amortizes every index push/pop to O(1), yielding O(N) total time and O(K) space.',
    license: LICENSE,
    timeLimitSec: 5,
    memoryLimitMb: 256,
    stopOnFirstFail: true,
    checker: { mode: 'exact' },
    testCases: [
      { input: '8 3\n1 3 -1 -3 5 3 6 7\n', expectedOutput: '3 3 5 5 6 7', hidden: false },
      { input: '3 1\n9 4 2\n', expectedOutput: '9 4 2', hidden: false },
      { input: '4 4\n-5 -2 -9 -3\n', expectedOutput: '-2', hidden: true },
      { input: '5 2\n5 4 3 2 1\n', expectedOutput: '5 4 3 2', hidden: true }
    ]
  },
  {
    slug: 'largest-histogram-span',
    title: 'Largest Telemetry Histogram',
    topic: 'stack',
    difficulty: 'hard',
    statement:
      'Given N non-negative bar heights (each bar width 1), compute the maximum rectangular area contained inside the histogram.',
    constraints: ['1 <= N <= 100,000', '0 <= H[i] <= 10^9'],
    starterCode: buildStandardStarterCode('Line 1: N | Line 2: N heights -> print max area'),
    hints: makeHints(
      'For each bar `i`, its maximal rectangle extends between the nearest shorter bars on its left and right.',
      'Use a monotonic increasing stack of indices; append a sentinel height `0` to flush all remaining bars.',
      'st=[]; for i=0..N: h=i<N?H[i]:0; while st and H[st[-1]]>h: pop mid; width=st?i-st[-1]-1:i; best=max(best, H[mid]*width)'
    ),
    editorial:
      'Single-pass monotonic increasing stack resolves both boundaries in O(N) time and O(N) space.',
    license: LICENSE,
    timeLimitSec: 5,
    memoryLimitMb: 256,
    stopOnFirstFail: true,
    checker: { mode: 'exact' },
    testCases: [
      { input: '6\n2 1 5 6 2 3\n', expectedOutput: '10', hidden: false },
      { input: '2\n2 4\n', expectedOutput: '4', hidden: false },
      { input: '4\n0 0 0 0\n', expectedOutput: '0', hidden: true },
      { input: '3\n1000000 1000000 1000000\n', expectedOutput: '3000000', hidden: true }
    ]
  },
  {
    slug: 'dijkstra-relay-latency',
    title: 'Shortest Relay Latency',
    topic: 'graphs',
    difficulty: 'hard',
    statement:
      'Given a directed weighted graph with N nodes (`1..N`) and M non-negative edges `u v w`, output the shortest distance from node `1` to node `N`, or `-1` if unreachable.',
    constraints: ['1 <= N <= 50,000', '0 <= M <= 100,000', '0 <= w <= 10^9'],
    starterCode: buildStandardStarterCode(
      'Line 1: N M | Next M lines: u v w -> print shortest dist or -1'
    ),
    hints: makeHints(
      'Non-negative edge weights allow greedy expansion from the closest unsettled node.',
      'Run Dijkstra’s algorithm using a binary min-heap keyed by cumulative distance, skipping stale heap pops.',
      'dist=[inf]; dist[1]=0; pq.push((0,1)); while pq: (d,u)=pop; if d>dist[u] continue; relax edges'
    ),
    editorial:
      'Binary-heap Dijkstra computes single-source shortest paths in O((N + M) log N) time.',
    license: LICENSE,
    timeLimitSec: 5,
    memoryLimitMb: 256,
    stopOnFirstFail: true,
    checker: { mode: 'exact' },
    testCases: [
      { input: '4 4\n1 2 4\n1 3 1\n3 2 2\n2 4 1\n', expectedOutput: '4', hidden: false },
      { input: '3 1\n1 2 5\n', expectedOutput: '-1', hidden: false },
      { input: '1 0\n', expectedOutput: '0', hidden: true },
      {
        input: '3 3\n1 2 1000000000\n2 3 1000000000\n1 3 5000000000\n',
        expectedOutput: '2000000000',
        hidden: true
      }
    ]
  },
  {
    slug: 'edit-distance-strings',
    title: 'Minimum String Edit Distance',
    topic: 'dp',
    difficulty: 'hard',
    statement:
      'Given two strings A and B (each on its own line; either may be empty), compute the minimum number of single-character insertions, deletions, or replacements required to transform A into B.',
    constraints: ['0 <= |A|, |B| <= 1,000'],
    starterCode: buildStandardStarterCode(
      'Line 1: string A | Line 2: string B -> print edit distance'
    ),
    hints: makeHints(
      'Compare prefixes `A[0..i-1]` and `B[0..j-1]`.',
      'If `A[i-1] == B[j-1]` cost is `dp[i-1][j-1]`; otherwise `1 + min(insert, delete, replace)`.',
      'Use two rolling rows of size |B|+1 for O(|B|) memory.'
    ),
    editorial:
      'Wagner-Fischer DP solves Levenshtein edit distance in O(|A| * |B|) time and O(min(|A|, |B|)) space.',
    license: LICENSE,
    timeLimitSec: 5,
    memoryLimitMb: 256,
    stopOnFirstFail: true,
    checker: { mode: 'exact' },
    testCases: [
      { input: 'horse\nros\n', expectedOutput: '3', hidden: false },
      { input: 'intention\nexecution\n', expectedOutput: '5', hidden: false },
      { input: 'orbit\norbit\n', expectedOutput: '0', hidden: true },
      { input: '\nabcd\n', expectedOutput: '4', hidden: true }
    ]
  },
  {
    slug: 'median-two-sorted-feeds',
    title: 'Median of Two Sorted Feeds',
    topic: 'binary-search',
    difficulty: 'hard',
    statement:
      'Given two sorted arrays of lengths N and M (`N + M >= 1`), compute the median of their combined sorted elements. Output with at least 5 decimal places (judged within 1e-5 float tolerance).',
    constraints: ['0 <= N, M <= 100,000', 'N + M >= 1', '-10^9 <= values <= 10^9'],
    starterCode: buildStandardStarterCode(
      'Line 1: N M | Line 2: N sorted | Line 3: M sorted -> print median'
    ),
    hints: makeHints(
      'Binary-search the partition cut `i` on the shorter array so `j = (N + M + 1)//2 - i`.',
      'Valid partition satisfies `A[i-1] <= B[j]` and `B[j-1] <= A[i]`.',
      'Adjust `lo`/`hi` on `i`; compute median from boundary max-left and min-right.'
    ),
    editorial:
      'Binary-search partitioning on the smaller array runs in O(log(min(N, M))) time and O(1) space.',
    license: LICENSE,
    timeLimitSec: 5,
    memoryLimitMb: 256,
    stopOnFirstFail: true,
    checker: { mode: 'float', floatTolerance: 1e-5 },
    testCases: [
      { input: '2 1\n1 3\n2\n', expectedOutput: '2.00000', hidden: false },
      { input: '2 2\n1 2\n3 4\n', expectedOutput: '2.50000', hidden: false },
      { input: '0 3\n\n5 10 20\n', expectedOutput: '10.00000', hidden: true },
      { input: '1 1\n-10\n-2\n', expectedOutput: '-6.00000', hidden: true }
    ]
  },
  {
    slug: 'streaming-median-tracker',
    title: 'Running Stream Medians',
    topic: 'heaps',
    difficulty: 'hard',
    statement:
      'You receive N integers one by one. After each arrival `i` (`1..N`), output the current median (with 1 decimal place, judged within 1e-5 float tolerance), one per line.',
    constraints: ['1 <= N <= 50,000', '-10^9 <= x <= 10^9'],
    starterCode: buildStandardStarterCode('Line 1: N | Line 2: N integers -> print N medians'),
    hints: makeHints(
      'Split seen numbers into a lower half and an upper half of balanced sizes.',
      'Use a max-heap for the lower half and a min-heap for the upper half so sizes differ by at most 1.',
      'Insert into lower, move max to upper if needed, rebalance sizes, emit top or average of two tops.'
    ),
    editorial:
      'Dual balanced heaps maintain the streaming median in O(N log N) total time and O(N) space.',
    license: LICENSE,
    timeLimitSec: 5,
    memoryLimitMb: 256,
    stopOnFirstFail: true,
    checker: { mode: 'float', floatTolerance: 1e-5 },
    testCases: [
      { input: '4\n5 15 1 3\n', expectedOutput: '5.0\n10.0\n5.0\n4.0', hidden: false },
      { input: '2\n2 4\n', expectedOutput: '2.0\n3.0', hidden: false },
      { input: '3\n-1 -2 -3\n', expectedOutput: '-1.0\n-1.5\n-2.0', hidden: true },
      { input: '1\n42\n', expectedOutput: '42.0', hidden: true }
    ]
  },
  // ======================== 2 EXTRA MEDIUM TO HIT 32 TOTAL ========================
  {
    slug: 'k-closest-waypoints',
    title: 'K Closest Waypoints',
    topic: 'heaps',
    difficulty: 'medium',
    statement:
      'Given N 2D integer coordinates `(x, y)` and an integer K, output the K coordinates closest to the origin `(0, 0)` by Euclidean distance (guaranteed unique K-th distance), one `x y` per line in any order.',
    constraints: ['1 <= K <= N <= 50,000', '-10^4 <= x, y <= 10^4'],
    starterCode: buildStandardStarterCode('Line 1: N K | Next N lines: x y -> print K lines "x y"'),
    hints: makeHints(
      'Compare squared distance `x*x + y*y` to avoid floating-point rounding.',
      'Maintain a max-heap of size K (or sort by `x*x + y*y` and take the first K).',
      'maxHeap of size K keyed by x*x+y*y; emit remaining K points'
    ),
    editorial:
      'Squared Euclidean distance avoids sqrt overhead; bounded max-heap selects K points in O(N log K) time.',
    license: LICENSE,
    timeLimitSec: 5,
    memoryLimitMb: 256,
    stopOnFirstFail: true,
    checker: { mode: 'unordered-lines' },
    testCases: [
      { input: '3 2\n3 3\n5 -1\n-2 4\n', expectedOutput: '3 3\n-2 4', hidden: false },
      { input: '2 1\n1 3\n-2 2\n', expectedOutput: '-2 2', hidden: false },
      { input: '3 3\n0 0\n1 0\n0 1\n', expectedOutput: '0 0\n1 0\n0 1', hidden: true },
      { input: '2 1\n0 0\n10 10\n', expectedOutput: '0 0', hidden: true }
    ]
  },
  {
    slug: 'trapped-coolant-volume',
    title: 'Trapped Coolant Volume',
    topic: 'two-pointers',
    difficulty: 'medium',
    statement:
      'Given N non-negative integer wall heights representing a 1D containment trench, compute how many total units of coolant can be trapped between the walls.',
    constraints: ['1 <= N <= 100,000', '0 <= H[i] <= 10^6'],
    starterCode: buildStandardStarterCode('Line 1: N | Line 2: N heights -> print trapped units'),
    hints: makeHints(
      'Water above index `i` is bounded by `min(maxLeft[i], maxRight[i]) - H[i]`.',
      'Two pointers moving inward from both ends track `leftMax` and `rightMax` in O(1) extra space.',
      'l=0,r=N-1,lm=0,rm=0; while l<r: advance side with smaller height and accumulate max-H'
    ),
    editorial:
      'Two-pointer boundary tracking computes trapped volume in O(N) time and O(1) auxiliary space.',
    license: LICENSE,
    timeLimitSec: 5,
    memoryLimitMb: 256,
    stopOnFirstFail: true,
    checker: { mode: 'exact' },
    testCases: [
      { input: '12\n0 1 0 2 1 0 1 3 2 1 2 1\n', expectedOutput: '6', hidden: false },
      { input: '6\n4 2 0 3 2 5\n', expectedOutput: '9', hidden: false },
      { input: '3\n1 2 3\n', expectedOutput: '0', hidden: true },
      { input: '1\n5\n', expectedOutput: '0', hidden: true }
    ]
  }
];

export const ORIGINAL_DSA_PROBLEMS: readonly SeedProblemDefinition[] = [
  ...BEGINNER_REALWORLD_PROBLEMS,
  ...INTERVIEW_DSA_PROBLEMS
];
