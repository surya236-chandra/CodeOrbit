import type { ProblemHintDto } from '@codeorbit/shared';
import type { SeedProblemDefinition } from './catalog.js';
import { buildStandardStarterCode } from './starterTemplates.js';

const LICENSE = 'CC-BY-4.0 (CodeOrbit Original)';

function makeHints(nudge: string, approach: string, pseudo: string): ProblemHintDto[] {
  return [
    { level: 1, title: 'Nudge', text: nudge },
    { level: 2, title: 'Approach', text: approach },
    { level: 3, title: 'Pseudo-code Outline', text: pseudo }
  ];
}

/**
 * 12 approachable real-world beginner coding challenges so new learners can
 * practice everyday logic (billing, validation, streaks, lookup, alerts)
 * before ramping up to interview DSA algorithms.
 */
export const BEGINNER_REALWORLD_PROBLEMS: readonly SeedProblemDefinition[] = [
  {
    slug: 'shopping-cart-checkout',
    title: 'Shopping Cart Checkout Total',
    topic: 'basics',
    difficulty: 'easy',
    statement:
      'An online store gives a 10% discount when your cart subtotal is at least `D`. Given `N` item prices and threshold `D`, compute the final payable amount (if subtotal >= D, subtract `floor(subtotal * 10 / 100)`).',
    constraints: ['1 <= N <= 10,000', '1 <= price[i] <= 100,000', '1 <= D <= 10^9'],
    starterCode: buildStandardStarterCode(
      'Line 1: N D | Line 2: N item prices -> print final payable integer'
    ),
    hints: makeHints(
      'First add up all item prices into a single `subtotal`.',
      'Check `if subtotal >= D`: subtract `Math.floor(subtotal / 10)` (10% off).',
      'subtotal = sum(prices); if subtotal >= D: subtotal -= floor(subtotal / 10); print(subtotal)'
    ),
    editorial:
      'Sum all prices in a single O(N) loop and apply integer 10% discount if the subtotal meets the store threshold.',
    license: LICENSE,
    timeLimitSec: 5,
    memoryLimitMb: 256,
    stopOnFirstFail: true,
    checker: { mode: 'exact' },
    testCases: [
      {
        input: '3 500\n200 250 150\n',
        expectedOutput: '540',
        hidden: false,
        explanation: 'Subtotal is 600 (>= 500), 10% off is 60, final bill = 540.'
      },
      {
        input: '2 500\n120 180\n',
        expectedOutput: '300',
        hidden: false,
        explanation: 'Subtotal is 300 (< 500), so no discount applies.'
      },
      { input: '1 100\n100\n', expectedOutput: '90', hidden: true },
      { input: '4 1000\n250 250 250 249\n', expectedOutput: '999', hidden: true }
    ]
  },
  {
    slug: 'password-strength-checker',
    title: 'Signup Password Strength Checker',
    topic: 'basics',
    difficulty: 'easy',
    statement:
      'A signup form requires a password to be at least 8 characters long and contain at least one uppercase letter (`A-Z`), one lowercase letter (`a-z`), and one digit (`0-9`). Given a password string (no spaces), print `STRONG` if it meets all rules, otherwise print `WEAK`.',
    constraints: ['1 <= |password| <= 128'],
    starterCode: buildStandardStarterCode('Line 1: password -> print STRONG or WEAK'),
    hints: makeHints(
      'Check length first (`len >= 8`), then inspect each character.',
      'Track three boolean flags: `hasUpper`, `hasLower`, and `hasDigit`.',
      'if len < 8 return WEAK; loop chars updating flags; return (hasUpper && hasLower && hasDigit) ? STRONG : WEAK'
    ),
    editorial:
      'A single O(N) character scan checks length and character-class flags cleanly without regex pitfalls.',
    license: LICENSE,
    timeLimitSec: 5,
    memoryLimitMb: 256,
    stopOnFirstFail: true,
    checker: { mode: 'exact' },
    testCases: [
      {
        input: 'Orbit2026\n',
        expectedOutput: 'STRONG',
        hidden: false,
        explanation: 'Length 9, has uppercase O, lowercase rbit, and digits.'
      },
      {
        input: 'orbit2026\n',
        expectedOutput: 'WEAK',
        hidden: false,
        explanation: 'Missing an uppercase letter.'
      },
      { input: 'Ab1\n', expectedOutput: 'WEAK', hidden: true },
      { input: 'MySafePass9\n', expectedOutput: 'STRONG', hidden: true }
    ]
  },
  {
    slug: 'exam-pass-counter',
    title: 'Classroom Pass Count & Top Score',
    topic: 'basics',
    difficulty: 'easy',
    statement:
      'Given `N` student exam scores (integers from 0 to 100), a student passes with a score `>= 40`. Print two space-separated integers: `<passedCount> <highestScore>`.',
    constraints: ['1 <= N <= 100,000', '0 <= score[i] <= 100'],
    starterCode: buildStandardStarterCode(
      'Line 1: N | Line 2: N scores -> print "passedCount highestScore"'
    ),
    hints: makeHints(
      'Maintain two variables while looping through the scores.',
      'Increment `passed` whenever `score >= 40` and update `highest = max(highest, score)`.',
      'passed=0; highest=0; for s in scores: if s>=40 passed++; if s>highest highest=s; print(passed, highest)'
    ),
    editorial:
      'One linear scan computes both the passing student count and maximum score in O(N) time and O(1) space.',
    license: LICENSE,
    timeLimitSec: 5,
    memoryLimitMb: 256,
    stopOnFirstFail: true,
    checker: { mode: 'exact' },
    testCases: [
      {
        input: '5\n35 40 88 22 95\n',
        expectedOutput: '3 95',
        hidden: false,
        explanation: 'Scores 40, 88, 95 pass (3 students); highest score is 95.'
      },
      {
        input: '3\n10 20 39\n',
        expectedOutput: '0 39',
        hidden: false,
        explanation: 'Nobody reached 40; highest score is 39.'
      },
      { input: '1\n100\n', expectedOutput: '1 100', hidden: true },
      { input: '4\n0 0 0 0\n', expectedOutput: '0 0', hidden: true }
    ]
  },
  {
    slug: 'mobile-data-cap-alert',
    title: 'Mobile Data Plan Cap Alert',
    topic: 'basics',
    difficulty: 'easy',
    statement:
      'A telecom app tracks daily data usage (in MB) for `N` days against a monthly plan limit `L` MB. Print the 1-based day number when total usage first strictly exceeds `L`, or print `SAFE` if total usage never exceeds `L`.',
    constraints: ['1 <= N <= 31', '0 <= usage[i] <= 50,000', '1 <= L <= 10^9'],
    starterCode: buildStandardStarterCode(
      'Line 1: N L | Line 2: N daily MB values -> print 1-based day or SAFE'
    ),
    hints: makeHints(
      'Add each day’s usage to a running total one day at a time.',
      'As soon as `total > L`, stop and print the 1-based day index (`i + 1`).',
      'total=0; for i=0..N-1: total+=usage[i]; if total>L return i+1; return SAFE'
    ),
    editorial:
      'Running accumulation detects the exact first day the limit is crossed in O(N) time and O(1) space.',
    license: LICENSE,
    timeLimitSec: 5,
    memoryLimitMb: 256,
    stopOnFirstFail: true,
    checker: { mode: 'exact' },
    testCases: [
      {
        input: '5 1000\n200 300 400 250 100\n',
        expectedOutput: '4',
        hidden: false,
        explanation: 'Running totals: 200, 500, 900, 1150 (> 1000 on day 4).'
      },
      {
        input: '3 1000\n300 400 300\n',
        expectedOutput: 'SAFE',
        hidden: false,
        explanation: 'Total is exactly 1000, which does not strictly exceed 1000.'
      },
      { input: '2 50\n51 10\n', expectedOutput: '1', hidden: true },
      { input: '4 500\n0 0 0 500\n', expectedOutput: 'SAFE', hidden: true }
    ]
  },
  {
    slug: 'duplicate-username-check',
    title: 'Duplicate Username Registration Check',
    topic: 'basics',
    difficulty: 'easy',
    statement:
      'Usernames on CodeOrbit are case-insensitive (`Surya` and `surya` count as the same username). Given `N` requested usernames, print `DUPLICATE` if any two collide, otherwise print `ALL_UNIQUE`.',
    constraints: ['1 <= N <= 50,000', '1 <= |username| <= 32'],
    starterCode: buildStandardStarterCode(
      'Line 1: N | Next N lines: username -> print DUPLICATE or ALL_UNIQUE'
    ),
    hints: makeHints(
      'Convert every username to lowercase before comparing.',
      'Store lowercase usernames in a `Set`; if a username is already in the set, return `DUPLICATE`.',
      'seen=Set(); for u in list: low=u.toLowerCase(); if seen.has(low) return DUPLICATE; seen.add(low); return ALL_UNIQUE'
    ),
    editorial:
      'Normalizing case and checking membership in a hash set runs in O(N) average time and O(N) space.',
    license: LICENSE,
    timeLimitSec: 5,
    memoryLimitMb: 256,
    stopOnFirstFail: true,
    checker: { mode: 'exact' },
    testCases: [
      {
        input: '3\nAlice\nbob\nalice\n',
        expectedOutput: 'DUPLICATE',
        hidden: false,
        explanation: 'Alice and alice match case-insensitively.'
      },
      { input: '3\nSurya\nDev01\nOrbit\n', expectedOutput: 'ALL_UNIQUE', hidden: false },
      { input: '1\nsolo\n', expectedOutput: 'ALL_UNIQUE', hidden: true },
      { input: '4\na\nb\nc\nC\n', expectedOutput: 'DUPLICATE', hidden: true }
    ]
  },
  {
    slug: 'movie-ticket-total',
    title: 'Cinema Group Ticket Billing',
    topic: 'basics',
    difficulty: 'easy',
    statement:
      'A movie theater prices tickets by age: children (`age < 12`) pay `100`, adults (`12 <= age <= 59`) pay `200`, and seniors (`age >= 60`) pay `150`. Given the ages of `N` visitors, output the total group bill.',
    constraints: ['1 <= N <= 50,000', '0 <= age[i] <= 120'],
    starterCode: buildStandardStarterCode('Line 1: N | Line 2: N ages -> print total ticket cost'),
    hints: makeHints(
      'Use a simple `if / else if / else` inside a loop over the ages.',
      'Add 100 if `age < 12`, 150 if `age >= 60`, otherwise 200.',
      'total=0; for a in ages: total += (a<12 ? 100 : a>=60 ? 150 : 200); print(total)'
    ),
    editorial:
      'A direct conditional accumulation computes the group bill in O(N) time and O(1) space.',
    license: LICENSE,
    timeLimitSec: 5,
    memoryLimitMb: 256,
    stopOnFirstFail: true,
    checker: { mode: 'exact' },
    testCases: [
      {
        input: '4\n8 25 65 12\n',
        expectedOutput: '650',
        hidden: false,
        explanation: '100 (child) + 200 (adult) + 150 (senior) + 200 (adult) = 650.'
      },
      { input: '2\n60 59\n', expectedOutput: '350', hidden: false },
      { input: '3\n0 11 12\n', expectedOutput: '400', hidden: true },
      { input: '1\n75\n', expectedOutput: '150', hidden: true }
    ]
  },
  {
    slug: 'chat-word-counter',
    title: 'Chat Message Word & Character Count',
    topic: 'basics',
    difficulty: 'easy',
    statement:
      'A chat composer shows live word and character counts. Given a single line of text (which may have leading, trailing, or multiple spaces between words), print `<wordCount> <nonSpaceCharCount>`.',
    constraints: ['0 <= |line| <= 100,000'],
    starterCode: buildStandardStarterCode(
      'Line 1: text message -> print "wordCount nonSpaceCharCount"'
    ),
    hints: makeHints(
      'Trim the string and split by whitespace runs (`\\s+`), watching out for an all-space string.',
      'Count non-space characters by summing the lengths of all extracted words.',
      'words = trimmed ? trimmed.split(/\\s+/) : []; chars = sum(w.length); print(words.length, chars)'
    ),
    editorial:
      'Splitting on whitespace handles repeated spaces cleanly in O(N) time and gives exact word & non-space counts.',
    license: LICENSE,
    timeLimitSec: 5,
    memoryLimitMb: 256,
    stopOnFirstFail: true,
    checker: { mode: 'exact' },
    testCases: [
      {
        input: '  Hello   CodeOrbit  IDE! \n',
        expectedOutput: '3 18',
        hidden: false,
        explanation: 'Words: Hello (5), CodeOrbit (9), IDE! (4) -> 3 words, 18 non-space chars.'
      },
      { input: 'OneWord\n', expectedOutput: '1 7', hidden: false },
      { input: '     \n', expectedOutput: '0 0', hidden: true },
      { input: 'a b c d\n', expectedOutput: '4 4', hidden: true }
    ]
  },
  {
    slug: 'bank-pin-masked',
    title: 'Mask Account Number for Receipt',
    topic: 'basics',
    difficulty: 'easy',
    statement:
      'Before printing a bank receipt, mask every character of an account number string `S` with `*` except the last 4 characters. If `|S| <= 4`, print `S` unchanged.',
    constraints: ['1 <= |S| <= 64', 'S contains alphanumeric characters without spaces'],
    starterCode: buildStandardStarterCode('Line 1: account string -> print masked string'),
    hints: makeHints(
      'Check if length is `<= 4` first — in that case return the string as-is.',
      'Repeat `*` `(len - 4)` times and append the last 4 characters (`slice(-4)`).',
      'if len<=4 return S; return "*".repeat(len-4) + S.slice(-4)'
    ),
    editorial: 'Simple string slicing and repetition mask account numbers safely in O(N) time.',
    license: LICENSE,
    timeLimitSec: 5,
    memoryLimitMb: 256,
    stopOnFirstFail: true,
    checker: { mode: 'exact' },
    testCases: [
      { input: '123456789012\n', expectedOutput: '********9012', hidden: false },
      { input: '4321\n', expectedOutput: '4321', hidden: false },
      { input: '99\n', expectedOutput: '99', hidden: true },
      { input: 'ACC98765\n', expectedOutput: '****8765', hidden: true }
    ]
  },
  {
    slug: 'attendance-longest-streak',
    title: 'Longest Daily Attendance Streak',
    topic: 'basics',
    difficulty: 'easy',
    statement:
      'A habit tracker stores your daily log as a string of `P` (present) and `A` (absent). Output the length of the longest consecutive streak of `P` days.',
    constraints: ['1 <= |S| <= 100,000', 'Characters are strictly P or A'],
    starterCode: buildStandardStarterCode('Line 1: string of P and A -> print max P streak'),
    hints: makeHints(
      'Keep a `currentStreak` counter that goes up by 1 on `P` and resets to 0 on `A`.',
      'Update `bestStreak = max(bestStreak, currentStreak)` on every character.',
      'cur=0; best=0; for ch in S: cur = (ch=="P" ? cur+1 : 0); best=max(best,cur); print(best)'
    ),
    editorial: 'Single-pass streak tracking finds the longest run in O(N) time and O(1) space.',
    license: LICENSE,
    timeLimitSec: 5,
    memoryLimitMb: 256,
    stopOnFirstFail: true,
    checker: { mode: 'exact' },
    testCases: [
      {
        input: 'PPAPPPAP\n',
        expectedOutput: '3',
        hidden: false,
        explanation: 'Longest consecutive P run is PPP (length 3).'
      },
      { input: 'AAAA\n', expectedOutput: '0', hidden: false },
      { input: 'PPPPP\n', expectedOutput: '5', hidden: true },
      { input: 'APAPPAPPPP\n', expectedOutput: '4', hidden: true }
    ]
  },
  {
    slug: 'grocery-item-search',
    title: 'Supermarket Price Lookup',
    topic: 'basics',
    difficulty: 'easy',
    statement:
      'You are given a store catalog of `N` lines, each containing `<itemName> <price>`, followed by a final line containing a query item name. Print the item’s price if found in the catalog, otherwise print `NOT_FOUND`.',
    constraints: ['1 <= N <= 50,000', 'Item names are single lowercase words'],
    starterCode: buildStandardStarterCode(
      'Line 1: N | Next N lines: name price | Last line: query -> print price or NOT_FOUND'
    ),
    hints: makeHints(
      'Store each `name -> price` entry inside a Map / dictionary.',
      'After loading all N items, look up the query key in O(1).',
      'catalog={}; for N lines: catalog[name]=price; print(catalog[query] ?? "NOT_FOUND")'
    ),
    editorial: 'Hash-table lookup answers price queries in O(N) build + O(1) lookup time.',
    license: LICENSE,
    timeLimitSec: 5,
    memoryLimitMb: 256,
    stopOnFirstFail: true,
    checker: { mode: 'exact' },
    testCases: [
      { input: '3\napple 120\nmilk 60\nbread 45\nmilk\n', expectedOutput: '60', hidden: false },
      { input: '2\nrice 80\nsugar 50\ncoffee\n', expectedOutput: 'NOT_FOUND', hidden: false },
      { input: '1\nwater 20\nwater\n', expectedOutput: '20', hidden: true },
      { input: '2\ntea 95\ncocoa 140\ntea\n', expectedOutput: '95', hidden: true }
    ]
  },
  {
    slug: 'delivery-box-splitter',
    title: 'Warehouse Delivery Van Counter',
    topic: 'basics',
    difficulty: 'easy',
    statement:
      'A warehouse needs to ship `P` packages and each delivery van carries at most `C` packages. Output the minimum number of vans needed to ship all `P` packages.',
    constraints: ['0 <= P <= 10^12', '1 <= C <= 10^9'],
    starterCode: buildStandardStarterCode('Line 1: P C -> print minimum vans needed'),
    hints: makeHints(
      'What happens when `P` is not evenly divisible by `C`? You need one extra van for the leftover packages.',
      'Use integer ceiling division: `P == 0 ? 0 : floor((P + C - 1) / C)` (avoiding float precision loss on 10^12!).',
      'if P==0 return 0; print((P + C - 1) // C)'
    ),
    editorial:
      'Exact integer ceiling division `(P + C - 1) // C` runs in O(1) time and avoids floating-point rounding bugs for large inputs.',
    license: LICENSE,
    timeLimitSec: 5,
    memoryLimitMb: 256,
    stopOnFirstFail: true,
    checker: { mode: 'exact' },
    testCases: [
      {
        input: '10 3\n',
        expectedOutput: '4',
        hidden: false,
        explanation: '3 vans hold 9 packages; 1 extra van carries the 10th package.'
      },
      { input: '12 4\n', expectedOutput: '3', hidden: false },
      { input: '0 5\n', expectedOutput: '0', hidden: true },
      { input: '1000000000001 1000000\n', expectedOutput: '1000001', hidden: true }
    ]
  },
  {
    slug: 'celsius-heat-advisory',
    title: 'Weather Heatwave Days Counter',
    topic: 'basics',
    difficulty: 'easy',
    statement:
      'A weather service flags a heatwave whenever a day’s peak temperature is at least `38` degrees Celsius. Given `N` daily integer temperatures, output how many heatwave days occurred.',
    constraints: ['1 <= N <= 100,000', '-50 <= temp[i] <= 60'],
    starterCode: buildStandardStarterCode(
      'Line 1: N | Line 2: N Celsius temps -> print count of days >= 38'
    ),
    hints: makeHints(
      'Loop over all N numbers and check `temp >= 38`.',
      'Count how many elements satisfy the condition.',
      'count=0; for t in temps: if t>=38 count++; print(count)'
    ),
    editorial: 'A direct linear filter counts threshold crossings in O(N) time and O(1) space.',
    license: LICENSE,
    timeLimitSec: 5,
    memoryLimitMb: 256,
    stopOnFirstFail: true,
    checker: { mode: 'exact' },
    testCases: [
      {
        input: '6\n32 38 41 37 39 35\n',
        expectedOutput: '3',
        hidden: false,
        explanation: '38, 41, and 39 meet the >= 38 heatwave threshold.'
      },
      { input: '3\n20 25 37\n', expectedOutput: '0', hidden: false },
      { input: '4\n38 38 38 38\n', expectedOutput: '4', hidden: true },
      { input: '2\n-10 45\n', expectedOutput: '1', hidden: true }
    ]
  }
];
