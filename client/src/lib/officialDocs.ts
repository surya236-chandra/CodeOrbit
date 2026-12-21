import type { DsaTopic, FileRecord, MvpLanguageId } from '@codeorbit/shared';

export interface OfficialDocLink {
  id: string;
  title: string;
  url: string;
  source: string;
  summary: string;
  category: string;
  accentClass: string;
}

export interface DsaTopicStudyGuide {
  topic: DsaTopic;
  label: string;
  summary: string;
  keyConcepts: readonly string[];
  officialGuides: readonly OfficialDocLink[];
  languageDocs: Record<MvpLanguageId, readonly OfficialDocLink[]>;
}

const LANG_COMMON: Record<MvpLanguageId, Record<string, OfficialDocLink>> = {
  javascript: {
    array: {
      id: 'mdn-array',
      title: 'MDN Array Reference',
      url: 'https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Array',
      source: 'MDN Web Docs',
      summary: 'Official reference for sort, slice, push/pop, map, filter, and reduce.',
      category: 'JavaScript',
      accentClass: 'text-amber-300 border-amber-400/35 bg-amber-500/10'
    },
    string: {
      id: 'mdn-string',
      title: 'MDN String Reference',
      url: 'https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/String',
      source: 'MDN Web Docs',
      summary: 'Official methods for charCodeAt, slice, split, indexOf, and UTF-16 indexing.',
      category: 'JavaScript',
      accentClass: 'text-amber-300 border-amber-400/35 bg-amber-500/10'
    },
    mapSet: {
      id: 'mdn-map-set',
      title: 'MDN Map & Set Collections',
      url: 'https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Map',
      source: 'MDN Web Docs',
      summary: 'O(1) average lookup hash tables and unique sets for frequency and graph state.',
      category: 'JavaScript',
      accentClass: 'text-amber-300 border-amber-400/35 bg-amber-500/10'
    },
    math: {
      id: 'mdn-math',
      title: 'MDN Math & BigInt Reference',
      url: 'https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Math',
      source: 'MDN Web Docs',
      summary: 'Official math utilities, floor/trunc division, powers, and BigInt precision.',
      category: 'JavaScript',
      accentClass: 'text-amber-300 border-amber-400/35 bg-amber-500/10'
    }
  },
  python: {
    dataStructures: {
      id: 'py-ds',
      title: 'Python Data Structures Tutorial',
      url: 'https://docs.python.org/3/tutorial/datastructures.html',
      source: 'Python Docs',
      summary: 'Official guide to lists, slices, sets, dicts, stacks, and list comprehensions.',
      category: 'Python',
      accentClass: 'text-indigo-300 border-indigo-400/35 bg-indigo-500/10'
    },
    collections: {
      id: 'py-collections',
      title: 'Python collections (deque, Counter, defaultdict)',
      url: 'https://docs.python.org/3/library/collections.html',
      source: 'Python Docs',
      summary: 'O(1) double-ended queues for BFS/sliding windows and hash counters.',
      category: 'Python',
      accentClass: 'text-indigo-300 border-indigo-400/35 bg-indigo-500/10'
    },
    bisect: {
      id: 'py-bisect',
      title: 'Python bisect (Binary Search)',
      url: 'https://docs.python.org/3/library/bisect.html',
      source: 'Python Docs',
      summary: 'Official bisect_left / bisect_right helpers for sorted-array binary search.',
      category: 'Python',
      accentClass: 'text-indigo-300 border-indigo-400/35 bg-indigo-500/10'
    },
    heapq: {
      id: 'py-heapq',
      title: 'Python heapq (Min-Heap / Priority Queue)',
      url: 'https://docs.python.org/3/library/heapq.html',
      source: 'Python Docs',
      summary: 'Official binary heap algorithm module for Dijkstra, scheduling, and top-K.',
      category: 'Python',
      accentClass: 'text-indigo-300 border-indigo-400/35 bg-indigo-500/10'
    },
    functools: {
      id: 'py-functools',
      title: 'Python functools.lru_cache & cache',
      url: 'https://docs.python.org/3/library/functools.html',
      source: 'Python Docs',
      summary: 'Official memoization decorators for top-down dynamic programming.',
      category: 'Python',
      accentClass: 'text-indigo-300 border-indigo-400/35 bg-indigo-500/10'
    },
    math: {
      id: 'py-math',
      title: 'Python math Module (gcd, isqrt, comb)',
      url: 'https://docs.python.org/3/library/math.html',
      source: 'Python Docs',
      summary: 'Official integer math, GCD/LCM, modular pow, and combinatorics.',
      category: 'Python',
      accentClass: 'text-indigo-300 border-indigo-400/35 bg-indigo-500/10'
    }
  },
  java: {
    collections: {
      id: 'java-util',
      title: 'OpenJDK 21 java.util Collections',
      url: 'https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/package-summary.html',
      source: 'Oracle Java 21',
      summary: 'Official docs for ArrayList, HashMap, HashSet, Arrays, and Collections.',
      category: 'Java 21',
      accentClass: 'text-rose-300 border-rose-400/35 bg-rose-500/10'
    },
    deque: {
      id: 'java-deque',
      title: 'Java 21 ArrayDeque (Stack & Queue)',
      url: 'https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/ArrayDeque.html',
      source: 'Oracle Java 21',
      summary: 'Recommended O(1) stack, queue, and monotonic deque implementation in Java.',
      category: 'Java 21',
      accentClass: 'text-rose-300 border-rose-400/35 bg-rose-500/10'
    },
    priorityQueue: {
      id: 'java-pq',
      title: 'Java 21 PriorityQueue (Binary Heap)',
      url: 'https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/PriorityQueue.html',
      source: 'Oracle Java 21',
      summary: 'Official min/max heap with custom Comparator support.',
      category: 'Java 21',
      accentClass: 'text-rose-300 border-rose-400/35 bg-rose-500/10'
    },
    stringBuilder: {
      id: 'java-sb',
      title: 'Java 21 String & StringBuilder',
      url: 'https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/lang/StringBuilder.html',
      source: 'Oracle Java 21',
      summary: 'Mutable O(n) string building and character manipulation APIs.',
      category: 'Java 21',
      accentClass: 'text-rose-300 border-rose-400/35 bg-rose-500/10'
    }
  },
  cpp: {
    algorithm: {
      id: 'cpp-algorithm',
      title: 'cppreference <algorithm> (sort, binary_search)',
      url: 'https://en.cppreference.com/w/cpp/algorithm',
      source: 'cppreference',
      summary: 'Official STL algorithms: sort, lower_bound, upper_bound, reverse, nth_element.',
      category: 'C++17',
      accentClass: 'text-purple-300 border-purple-400/35 bg-purple-500/10'
    },
    containers: {
      id: 'cpp-containers',
      title: 'cppreference STL Containers',
      url: 'https://en.cppreference.com/w/cpp/container',
      source: 'cppreference',
      summary: 'Reference for vector, deque, stack, queue, unordered_map, set, and priority_queue.',
      category: 'C++17',
      accentClass: 'text-purple-300 border-purple-400/35 bg-purple-500/10'
    },
    string: {
      id: 'cpp-string',
      title: 'cppreference std::string',
      url: 'https://en.cppreference.com/w/cpp/string/basic_string',
      source: 'cppreference',
      summary: 'Official string operations, substr, find, and in-place mutation complexity.',
      category: 'C++17',
      accentClass: 'text-purple-300 border-purple-400/35 bg-purple-500/10'
    },
    numeric: {
      id: 'cpp-numeric',
      title: 'cppreference <numeric> (gcd, partial_sum)',
      url: 'https://en.cppreference.com/w/cpp/numeric',
      source: 'cppreference',
      summary: 'C++17 std::gcd, std::lcm, accumulate, and prefix-sum helpers.',
      category: 'C++17',
      accentClass: 'text-purple-300 border-purple-400/35 bg-purple-500/10'
    }
  }
};

export const DSA_TOPIC_STUDY_GUIDES: Record<DsaTopic, DsaTopicStudyGuide> = {
  basics: {
    topic: 'basics',
    label: 'Programming Fundamentals & I/O',
    summary:
      'Master clean standard input/output parsing, loops, conditionals, and edge-case handling.',
    keyConcepts: [
      'Time & Space Complexity',
      'Fast Stdin/Stdout',
      'Edge Cases (0, empty, negative)',
      'Integer Bounds'
    ],
    officialGuides: [
      {
        id: 'usaco-time',
        title: 'USACO Guide — Time Complexity & Basics',
        url: 'https://usaco.guide/bronze/time-comp',
        source: 'USACO Guide',
        summary: 'Estimating Big-O runtime against typical 10^8 operations/sec judge constraints.',
        category: 'DSA Guide',
        accentClass: 'text-cyan-300 border-cyan-400/35 bg-cyan-500/10'
      }
    ],
    languageDocs: {
      javascript: [LANG_COMMON.javascript.array!, LANG_COMMON.javascript.math!],
      python: [LANG_COMMON.python.dataStructures!],
      java: [LANG_COMMON.java.collections!],
      cpp: [LANG_COMMON.cpp.containers!]
    }
  },
  arrays: {
    topic: 'arrays',
    label: 'Arrays & Prefix Sums',
    summary:
      'Focus on contiguous memory traversal, in-place swaps, sorting, and prefix/difference arrays.',
    keyConcepts: [
      'Prefix Sums',
      'Kadane Subarray',
      'Sorting + Comparators',
      'In-Place Partitioning'
    ],
    officialGuides: [
      {
        id: 'usaco-prefix',
        title: 'USACO Guide — Prefix Sums',
        url: 'https://usaco.guide/silver/prefix-sums',
        source: 'USACO Guide',
        summary: 'Compute range queries in O(1) after O(n) preprocessing.',
        category: 'DSA Guide',
        accentClass: 'text-cyan-300 border-cyan-400/35 bg-cyan-500/10'
      }
    ],
    languageDocs: {
      javascript: [LANG_COMMON.javascript.array!],
      python: [LANG_COMMON.python.dataStructures!],
      java: [LANG_COMMON.java.collections!],
      cpp: [LANG_COMMON.cpp.algorithm!, LANG_COMMON.cpp.containers!]
    }
  },
  strings: {
    topic: 'strings',
    label: 'Strings & Pattern Matching',
    summary:
      'Avoid O(n^2) concatenation; use character frequency tables, builders, and prefix-function patterns.',
    keyConcepts: [
      'Frequency Arrays',
      'StringBuilder / Join',
      'Palindromes',
      'Prefix Function (KMP)'
    ],
    officialGuides: [
      {
        id: 'cp-kmp',
        title: 'CP-Algorithms — String Prefix Function & Hashing',
        url: 'https://cp-algorithms.com/string/prefix-function.html',
        source: 'CP-Algorithms',
        summary: 'Linear-time substring search, prefix tables, and rolling string hashes.',
        category: 'DSA Guide',
        accentClass: 'text-cyan-300 border-cyan-400/35 bg-cyan-500/10'
      }
    ],
    languageDocs: {
      javascript: [LANG_COMMON.javascript.string!],
      python: [LANG_COMMON.python.collections!],
      java: [LANG_COMMON.java.stringBuilder!],
      cpp: [LANG_COMMON.cpp.string!]
    }
  },
  hashing: {
    topic: 'hashing',
    label: 'Hash Maps & Sets',
    summary: 'Trade O(n) extra space for O(1) average lookup to eliminate nested loops.',
    keyConcepts: [
      'Frequency Counting',
      'Complement Lookup (Two-Sum)',
      'Deduplication',
      'Prefix-Sum + Map'
    ],
    officialGuides: [
      {
        id: 'usaco-sets-maps',
        title: 'USACO Guide — Sets & Maps',
        url: 'https://usaco.guide/bronze/intro-sets',
        source: 'USACO Guide',
        summary: 'When to pick hash tables vs ordered maps and common lookup patterns.',
        category: 'DSA Guide',
        accentClass: 'text-cyan-300 border-cyan-400/35 bg-cyan-500/10'
      }
    ],
    languageDocs: {
      javascript: [LANG_COMMON.javascript.mapSet!],
      python: [LANG_COMMON.python.collections!],
      java: [LANG_COMMON.java.collections!],
      cpp: [LANG_COMMON.cpp.containers!]
    }
  },
  'two-pointers': {
    topic: 'two-pointers',
    label: 'Two Pointers',
    summary:
      'Move left/right indices monotonically across sorted or partitioned sequences in O(n).',
    keyConcepts: [
      'Opposite-End Pointers',
      'Fast & Slow Pointers',
      'Sorted Pair Search',
      'In-Place Deduplication'
    ],
    officialGuides: [
      {
        id: 'usaco-two-pointers',
        title: 'USACO Guide — Two Pointers',
        url: 'https://usaco.guide/silver/two-pointers',
        source: 'USACO Guide',
        summary: 'Core invariants that guarantee each pointer advances at most n times.',
        category: 'DSA Guide',
        accentClass: 'text-cyan-300 border-cyan-400/35 bg-cyan-500/10'
      }
    ],
    languageDocs: {
      javascript: [LANG_COMMON.javascript.array!],
      python: [LANG_COMMON.python.dataStructures!],
      java: [LANG_COMMON.java.collections!],
      cpp: [LANG_COMMON.cpp.algorithm!]
    }
  },
  'sliding-window': {
    topic: 'sliding-window',
    label: 'Sliding Window',
    summary:
      'Maintain a dynamic window [L, R] expanding right and shrinking left while preserving an invariant.',
    keyConcepts: [
      'Fixed-Size Window',
      'Variable-Size Shrink Loop',
      'Window Frequency Map',
      'Monotonic Deque'
    ],
    officialGuides: [
      {
        id: 'usaco-sliding',
        title: 'USACO Guide — Sliding Window',
        url: 'https://usaco.guide/gold/sliding-window',
        source: 'USACO Guide',
        summary: 'Linear-time subarray/substring optimization with maps and monotonic deques.',
        category: 'DSA Guide',
        accentClass: 'text-cyan-300 border-cyan-400/35 bg-cyan-500/10'
      }
    ],
    languageDocs: {
      javascript: [LANG_COMMON.javascript.mapSet!],
      python: [LANG_COMMON.python.collections!],
      java: [LANG_COMMON.java.deque!],
      cpp: [LANG_COMMON.cpp.containers!]
    }
  },
  stack: {
    topic: 'stack',
    label: 'Stacks & Monotonic Stacks',
    summary:
      'Use LIFO order for nested bracket matching, expression parsing, and next-greater-element scans.',
    keyConcepts: [
      'Balanced Delimiters',
      'Monotonic Increasing/Decreasing Stack',
      'Next Greater Element',
      'Undo/Expression Eval'
    ],
    officialGuides: [
      {
        id: 'cp-min-stack',
        title: 'CP-Algorithms — Minimum Stack & Monotonic Queue',
        url: 'https://cp-algorithms.com/data_structures/stack_queue_modification.html',
        source: 'CP-Algorithms',
        summary: 'O(1) amortized min/max queries with stacks and deques.',
        category: 'DSA Guide',
        accentClass: 'text-cyan-300 border-cyan-400/35 bg-cyan-500/10'
      }
    ],
    languageDocs: {
      javascript: [LANG_COMMON.javascript.array!],
      python: [LANG_COMMON.python.collections!],
      java: [LANG_COMMON.java.deque!],
      cpp: [LANG_COMMON.cpp.containers!]
    }
  },
  'linked-list': {
    topic: 'linked-list',
    label: 'Linked Lists & Pointer Rewiring',
    summary:
      'Use dummy head nodes and careful pointer updates to reverse, merge, or detect cycles cleanly.',
    keyConcepts: [
      'Dummy Sentinel Node',
      'In-Place Reversal',
      'Floyd Tortoise & Hare',
      'Merge Two Sorted Lists'
    ],
    officialGuides: [
      {
        id: 'cp-floyd',
        title: 'CP-Algorithms — Cycle Detection (Floyd / Brent)',
        url: 'https://cp-algorithms.com/others/tortoise_and_hare.html',
        source: 'CP-Algorithms',
        summary: 'O(1)-space cycle detection using slow and fast pointers.',
        category: 'DSA Guide',
        accentClass: 'text-cyan-300 border-cyan-400/35 bg-cyan-500/10'
      }
    ],
    languageDocs: {
      javascript: [LANG_COMMON.javascript.array!],
      python: [LANG_COMMON.python.collections!],
      java: [LANG_COMMON.java.deque!],
      cpp: [LANG_COMMON.cpp.containers!]
    }
  },
  trees: {
    topic: 'trees',
    label: 'Trees & Hierarchical Traversals',
    summary:
      'Model recursive subtrees via DFS (preorder/inorder/postorder) and level-by-level BFS.',
    keyConcepts: ['DFS Traversals', 'BFS Level Order', 'BST Invariant', 'Subtree DP & Diameter'],
    officialGuides: [
      {
        id: 'usaco-trees',
        title: 'USACO Guide — Introduction to Tree Algorithms',
        url: 'https://usaco.guide/silver/intro-tree',
        source: 'USACO Guide',
        summary: 'Rooted traversals, subtree sizes, and tree diameter patterns.',
        category: 'DSA Guide',
        accentClass: 'text-cyan-300 border-cyan-400/35 bg-cyan-500/10'
      }
    ],
    languageDocs: {
      javascript: [LANG_COMMON.javascript.array!],
      python: [LANG_COMMON.python.collections!],
      java: [LANG_COMMON.java.deque!],
      cpp: [LANG_COMMON.cpp.containers!]
    }
  },
  graphs: {
    topic: 'graphs',
    label: 'Graphs, BFS/DFS & Shortest Paths',
    summary:
      'Represent sparse graphs with adjacency lists; pick BFS for unweighted shortest paths and Dijkstra for weighted.',
    keyConcepts: [
      'Adjacency List',
      'Visited Set / Grid Bounds',
      'Topological Sort (Kahn)',
      'Dijkstra / Union-Find'
    ],
    officialGuides: [
      {
        id: 'cp-bfs',
        title: 'CP-Algorithms — Breadth-First Search & Graphs',
        url: 'https://cp-algorithms.com/graph/breadth-first-search.html',
        source: 'CP-Algorithms',
        summary: 'BFS shortest path reconstruction, connected components, and graph traversal.',
        category: 'DSA Guide',
        accentClass: 'text-cyan-300 border-cyan-400/35 bg-cyan-500/10'
      },
      {
        id: 'cp-dijkstra',
        title: 'CP-Algorithms — Dijkstra Shortest Path',
        url: 'https://cp-algorithms.com/graph/dijkstra_sparse.html',
        source: 'CP-Algorithms',
        summary: 'Priority-queue O((V + E) log V) shortest path on non-negative weighted graphs.',
        category: 'DSA Guide',
        accentClass: 'text-cyan-300 border-cyan-400/35 bg-cyan-500/10'
      }
    ],
    languageDocs: {
      javascript: [LANG_COMMON.javascript.mapSet!],
      python: [LANG_COMMON.python.collections!, LANG_COMMON.python.heapq!],
      java: [LANG_COMMON.java.deque!, LANG_COMMON.java.priorityQueue!],
      cpp: [LANG_COMMON.cpp.containers!]
    }
  },
  dp: {
    topic: 'dp',
    label: 'Dynamic Programming',
    summary:
      'Define state clearly, write the recurrence transition, identify base cases, and memoize or tabulate.',
    keyConcepts: [
      'State Definition',
      'Top-Down Memoization',
      'Bottom-Up Tabulation',
      '1D/2D Knapsack & LIS'
    ],
    officialGuides: [
      {
        id: 'usaco-dp',
        title: 'USACO Guide — Introduction to Dynamic Programming',
        url: 'https://usaco.guide/gold/intro-dp',
        source: 'USACO Guide',
        summary: 'Structured framework for converting exponential recursion into polynomial DP.',
        category: 'DSA Guide',
        accentClass: 'text-cyan-300 border-cyan-400/35 bg-cyan-500/10'
      }
    ],
    languageDocs: {
      javascript: [LANG_COMMON.javascript.array!, LANG_COMMON.javascript.mapSet!],
      python: [LANG_COMMON.python.functools!],
      java: [LANG_COMMON.java.collections!],
      cpp: [LANG_COMMON.cpp.containers!]
    }
  },
  'binary-search': {
    topic: 'binary-search',
    label: 'Binary Search & Monotonic Predicates',
    summary:
      'Search sorted arrays OR binary-search the answer space whenever feasibility is monotonic (FFF...TTT).',
    keyConcepts: [
      'Lower / Upper Bound',
      'Binary Search on Answer',
      'Overflow-Safe Mid',
      'Loop Invariant [lo, hi]'
    ],
    officialGuides: [
      {
        id: 'usaco-bsearch',
        title: 'USACO Guide — Binary Search on Monotonic Functions',
        url: 'https://usaco.guide/silver/binary-search',
        source: 'USACO Guide',
        summary: 'Bug-free binary search templates without off-by-one infinite loops.',
        category: 'DSA Guide',
        accentClass: 'text-cyan-300 border-cyan-400/35 bg-cyan-500/10'
      }
    ],
    languageDocs: {
      javascript: [LANG_COMMON.javascript.array!],
      python: [LANG_COMMON.python.bisect!],
      java: [LANG_COMMON.java.collections!],
      cpp: [LANG_COMMON.cpp.algorithm!]
    }
  },
  greedy: {
    topic: 'greedy',
    label: 'Greedy Algorithms & Intervals',
    summary:
      'Sort by the key decision metric (e.g. end time, ratio) and prove the local choice never blocks an optimal solution.',
    keyConcepts: [
      'Interval Scheduling',
      'Sort-First Strategy',
      'Exchange Argument',
      'Greedy + Heap'
    ],
    officialGuides: [
      {
        id: 'usaco-greedy',
        title: 'USACO Guide — Greedy Algorithms with Sorting',
        url: 'https://usaco.guide/silver/greedy-sorting',
        source: 'USACO Guide',
        summary: 'Classic interval scheduling, deadline ordering, and exchange-proof techniques.',
        category: 'DSA Guide',
        accentClass: 'text-cyan-300 border-cyan-400/35 bg-cyan-500/10'
      }
    ],
    languageDocs: {
      javascript: [LANG_COMMON.javascript.array!],
      python: [LANG_COMMON.python.heapq!],
      java: [LANG_COMMON.java.priorityQueue!],
      cpp: [LANG_COMMON.cpp.algorithm!]
    }
  },
  math: {
    topic: 'math',
    label: 'Number Theory & Modular Math',
    summary:
      'Apply Euclidean GCD, Sieve of Eratosthenes, binary exponentiation, and careful modulo arithmetic.',
    keyConcepts: [
      'Euclidean GCD / LCM',
      'Binary Exponentiation',
      'Prime Sieve',
      'Modular Arithmetic'
    ],
    officialGuides: [
      {
        id: 'cp-gcd',
        title: 'CP-Algorithms — Euclidean GCD & Binary Exponentiation',
        url: 'https://cp-algorithms.com/algebra/euclid-algorithm.html',
        source: 'CP-Algorithms',
        summary: 'O(log min(a, b)) GCD/LCM and fast modular exponentiation fundamentals.',
        category: 'DSA Guide',
        accentClass: 'text-cyan-300 border-cyan-400/35 bg-cyan-500/10'
      }
    ],
    languageDocs: {
      javascript: [LANG_COMMON.javascript.math!],
      python: [LANG_COMMON.python.math!],
      java: [LANG_COMMON.java.collections!],
      cpp: [LANG_COMMON.cpp.numeric!]
    }
  },
  heaps: {
    topic: 'heaps',
    label: 'Heaps & Priority Queues',
    summary:
      'Maintain running min/max in O(log n) for top-K elements, K-way merges, and median streams.',
    keyConcepts: ['Min-Heap / Max-Heap', 'Top-K Pattern', 'Two-Heap Median', 'Lazy Deletion'],
    officialGuides: [
      {
        id: 'usaco-pq',
        title: 'USACO Guide — Priority Queues',
        url: 'https://usaco.guide/silver/priority-queues',
        source: 'USACO Guide',
        summary:
          'Using binary heaps for greedy scheduling, streaming medians, and graph shortest paths.',
        category: 'DSA Guide',
        accentClass: 'text-cyan-300 border-cyan-400/35 bg-cyan-500/10'
      }
    ],
    languageDocs: {
      javascript: [LANG_COMMON.javascript.array!],
      python: [LANG_COMMON.python.heapq!],
      java: [LANG_COMMON.java.priorityQueue!],
      cpp: [LANG_COMMON.cpp.containers!]
    }
  }
};

export const WORKSPACE_OFFICIAL_DOCS: readonly OfficialDocLink[] = [
  {
    id: 'react',
    title: 'React 19 Official Docs',
    url: 'https://react.dev/reference/react',
    source: 'react.dev',
    summary: 'Hooks (useState, useEffect, useMemo), components, forms, and rendering reference.',
    category: 'Frontend',
    accentClass: 'text-cyan-300 border-cyan-400/35 bg-cyan-500/10'
  },
  {
    id: 'vite',
    title: 'Vite Official Guide',
    url: 'https://vite.dev/guide/',
    source: 'vite.dev',
    summary: 'Dev server config, HMR, env vars, proxy rules, and production builds.',
    category: 'Frontend',
    accentClass: 'text-violet-300 border-violet-400/35 bg-violet-500/10'
  },
  {
    id: 'nextjs',
    title: 'Next.js App Router Docs',
    url: 'https://nextjs.org/docs/app',
    source: 'nextjs.org',
    summary: 'Layouts, Server/Client Components, Route Handlers, and routing conventions.',
    category: 'Frontend',
    accentClass: 'text-violet-300 border-violet-400/35 bg-violet-500/10'
  },
  {
    id: 'vue',
    title: 'Vue 3 Official Guide',
    url: 'https://vuejs.org/guide/introduction.html',
    source: 'vuejs.org',
    summary: 'Composition API, ref/reactive, Single-File Components, and lifecycle hooks.',
    category: 'Frontend',
    accentClass: 'text-emerald-300 border-emerald-400/35 bg-emerald-500/10'
  },
  {
    id: 'svelte',
    title: 'Svelte 5 Official Docs',
    url: 'https://svelte.dev/docs/svelte/overview',
    source: 'svelte.dev',
    summary: 'Runes ($state, $derived, $effect), components, and reactive templates.',
    category: 'Frontend',
    accentClass: 'text-orange-300 border-orange-400/35 bg-orange-500/10'
  },
  {
    id: 'typescript',
    title: 'TypeScript Official Handbook',
    url: 'https://www.typescriptlang.org/docs/handbook/intro.html',
    source: 'typescriptlang.org',
    summary: 'Type narrowing, generics, interfaces, utility types, and tsconfig options.',
    category: 'Language',
    accentClass: 'text-sky-300 border-sky-400/35 bg-sky-500/10'
  },
  {
    id: 'javascript',
    title: 'MDN JavaScript Reference',
    url: 'https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference',
    source: 'MDN Web Docs',
    summary: 'Built-in objects, async/await, Promises, Modules, Fetch API, and DOM APIs.',
    category: 'Language',
    accentClass: 'text-amber-300 border-amber-400/35 bg-amber-500/10'
  },
  {
    id: 'nodejs',
    title: 'Node.js v24 Official API Docs',
    url: 'https://nodejs.org/docs/latest-v24.x/api/',
    source: 'nodejs.org',
    summary: 'Core modules: fs, path, http, crypto, streams, process, and ESM loaders.',
    category: 'Backend',
    accentClass: 'text-lime-300 border-lime-400/35 bg-lime-500/10'
  },
  {
    id: 'express',
    title: 'Express.js Official API & Routing',
    url: 'https://expressjs.com/en/guide/routing.html',
    source: 'expressjs.com',
    summary: 'Routers, middleware pipelines, JSON parsing, and error handling in Express.',
    category: 'Backend',
    accentClass: 'text-lime-300 border-lime-400/35 bg-lime-500/10'
  },
  {
    id: 'zod',
    title: 'Zod Schema Validation Docs',
    url: 'https://zod.dev/',
    source: 'zod.dev',
    summary: 'Runtime request validation, type inference, transforms, and safeParse.',
    category: 'Backend',
    accentClass: 'text-blue-300 border-blue-400/35 bg-blue-500/10'
  },
  {
    id: 'fastapi',
    title: 'FastAPI Official Documentation',
    url: 'https://fastapi.tiangolo.com/tutorial/',
    source: 'fastapi.tiangolo.com',
    summary: 'Path operations, Pydantic models, dependency injection, and OpenAPI /docs.',
    category: 'Backend',
    accentClass: 'text-teal-300 border-teal-400/35 bg-teal-500/10'
  },
  {
    id: 'flask',
    title: 'Flask Official Quickstart',
    url: 'https://flask.palletsprojects.com/en/stable/quickstart/',
    source: 'palletsprojects.com',
    summary: 'Routes, Jinja templates, request/jsonify helpers, and blueprints.',
    category: 'Backend',
    accentClass: 'text-indigo-300 border-indigo-400/35 bg-indigo-500/10'
  },
  {
    id: 'python',
    title: 'Python 3 Official Documentation',
    url: 'https://docs.python.org/3/',
    source: 'docs.python.org',
    summary: 'Language reference, standard library, typing, asyncio, and pip packaging.',
    category: 'Language',
    accentClass: 'text-indigo-300 border-indigo-400/35 bg-indigo-500/10'
  },
  {
    id: 'java',
    title: 'OpenJDK 21 Java SE API Docs',
    url: 'https://docs.oracle.com/en/java/javase/21/docs/api/index.html',
    source: 'Oracle Java 21',
    summary: 'Standard classes, java.util collections, Streams, Optional, and I/O APIs.',
    category: 'Language',
    accentClass: 'text-rose-300 border-rose-400/35 bg-rose-500/10'
  },
  {
    id: 'cpp',
    title: 'cppreference C++17 Standard Library',
    url: 'https://en.cppreference.com/w/cpp',
    source: 'cppreference',
    summary: 'STL containers, iterators, algorithms, smart pointers, and complexity guarantees.',
    category: 'Language',
    accentClass: 'text-purple-300 border-purple-400/35 bg-purple-500/10'
  },
  {
    id: 'html',
    title: 'MDN HTML5 Elements Reference',
    url: 'https://developer.mozilla.org/en-US/docs/Web/HTML/Element',
    source: 'MDN Web Docs',
    summary: 'Semantic HTML tags, forms, landmarks, media, and accessibility attributes.',
    category: 'Web',
    accentClass: 'text-orange-300 border-orange-400/35 bg-orange-500/10'
  },
  {
    id: 'css',
    title: 'MDN CSS & Layout Reference',
    url: 'https://developer.mozilla.org/en-US/docs/Web/CSS',
    source: 'MDN Web Docs',
    summary: 'Flexbox, CSS Grid, custom properties, selectors, and responsive design.',
    category: 'Web',
    accentClass: 'text-pink-300 border-pink-400/35 bg-pink-500/10'
  },
  {
    id: 'tailwind',
    title: 'Tailwind CSS Official Docs',
    url: 'https://tailwindcss.com/docs',
    source: 'tailwindcss.com',
    summary: 'Utility classes for layout, spacing, typography, colors, and responsive breakpoints.',
    category: 'Web',
    accentClass: 'text-cyan-300 border-cyan-400/35 bg-cyan-500/10'
  },
  {
    id: 'mongodb',
    title: 'MongoDB Manual & Queries',
    url: 'https://www.mongodb.com/docs/manual/',
    source: 'mongodb.com',
    summary: 'CRUD operators, compound indexes, aggregation pipelines, and schema design.',
    category: 'Database',
    accentClass: 'text-emerald-300 border-emerald-400/35 bg-emerald-500/10'
  },
  {
    id: 'redis',
    title: 'Redis Official Commands',
    url: 'https://redis.io/docs/latest/commands/',
    source: 'redis.io',
    summary: 'Strings, hashes, TTL expiration, pub/sub, and atomic rate-limiting commands.',
    category: 'Database',
    accentClass: 'text-rose-300 border-rose-400/35 bg-rose-500/10'
  }
];

const DOCS_BY_ID = new Map(WORKSPACE_OFFICIAL_DOCS.map((d) => [d.id, d]));

export function getContextualWorkspaceDocs(input: {
  projectLanguage: string;
  template?: string;
  activeFilePath?: string | null;
  files: Pick<FileRecord, 'path' | 'content'>[];
}): { recommended: OfficialDocLink[]; all: readonly OfficialDocLink[] } {
  const picked = new Set<string>();
  const add = (id: string) => {
    if (DOCS_BY_ID.has(id)) picked.add(id);
  };

  // 1. Detect from active file extension
  const active = (input.activeFilePath ?? '').toLowerCase();
  if (active.endsWith('.tsx')) {
    add('react');
    add('typescript');
  } else if (active.endsWith('.jsx')) {
    add('react');
    add('javascript');
  } else if (active.endsWith('.ts')) {
    add('typescript');
    add('nodejs');
  } else if (active.endsWith('.js') || active.endsWith('.mjs') || active.endsWith('.cjs')) {
    add('javascript');
    add('nodejs');
  } else if (active.endsWith('.vue')) {
    add('vue');
    add('vite');
  } else if (active.endsWith('.svelte')) {
    add('svelte');
    add('vite');
  } else if (active.endsWith('.py')) {
    add('python');
  } else if (active.endsWith('.java')) {
    add('java');
  } else if (active.endsWith('.cpp') || active.endsWith('.cc') || active.endsWith('.hpp')) {
    add('cpp');
  } else if (active.endsWith('.html')) {
    add('html');
    add('css');
  } else if (active.endsWith('.css') || active.endsWith('.scss')) {
    add('css');
    add('tailwind');
  }

  // 2. Detect from template
  const tpl = (input.template ?? '').toLowerCase();
  if (tpl === 'react-vite') {
    add('react');
    add('vite');
    add('javascript');
  } else if (tpl === 'react-ts') {
    add('react');
    add('typescript');
    add('vite');
  } else if (tpl === 'nextjs-starter') {
    add('nextjs');
    add('react');
    add('typescript');
  } else if (tpl === 'vue-vite') {
    add('vue');
    add('vite');
  } else if (tpl === 'svelte-vite') {
    add('svelte');
    add('vite');
  } else if (tpl === 'express-api') {
    add('express');
    add('nodejs');
    add('javascript');
  } else if (tpl === 'node-ts-api') {
    add('express');
    add('typescript');
    add('zod');
    add('nodejs');
  } else if (tpl === 'python-fastapi') {
    add('fastapi');
    add('python');
  } else if (tpl === 'python-flask') {
    add('flask');
    add('python');
  } else if (tpl === 'mern-starter') {
    add('react');
    add('express');
    add('vite');
    add('mongodb');
  } else if (tpl === 'tailwind-html' || tpl === 'web-html-css-js') {
    add('html');
    add('css');
    add('javascript');
    add('tailwind');
  }

  // 3. Detect from package.json / requirements.txt dependencies
  const pkgFile = input.files.find((f) => f.path.toLowerCase() === 'package.json');
  if (pkgFile) {
    try {
      const parsed = JSON.parse(pkgFile.content) as {
        dependencies?: Record<string, string>;
        devDependencies?: Record<string, string>;
      };
      const depNames = Object.keys({
        ...(parsed.dependencies ?? {}),
        ...(parsed.devDependencies ?? {})
      }).map((k) => k.toLowerCase());
      if (depNames.includes('react')) add('react');
      if (depNames.includes('next')) add('nextjs');
      if (depNames.includes('vite')) add('vite');
      if (depNames.includes('vue')) add('vue');
      if (depNames.includes('svelte')) add('svelte');
      if (depNames.includes('express')) add('express');
      if (depNames.includes('zod')) add('zod');
      if (depNames.includes('tailwindcss')) add('tailwind');
      if (depNames.includes('mongoose') || depNames.includes('mongodb')) add('mongodb');
      if (depNames.includes('redis') || depNames.includes('ioredis')) add('redis');
      if (depNames.includes('typescript')) add('typescript');
    } catch {
      // Malformed package.json ignored safely
    }
  }

  const reqFile = input.files.find((f) => f.path.toLowerCase() === 'requirements.txt');
  if (reqFile) {
    const reqLower = reqFile.content.toLowerCase();
    if (reqLower.includes('fastapi')) add('fastapi');
    if (reqLower.includes('flask')) add('flask');
    add('python');
  }

  // 4. Fallback to project language so recommended list is never empty
  const lang = input.projectLanguage.toLowerCase();
  if (lang === 'javascript') {
    add('javascript');
    add('nodejs');
  } else if (lang === 'typescript') {
    add('typescript');
    add('javascript');
  } else if (lang === 'python') {
    add('python');
  } else if (lang === 'java') {
    add('java');
  } else if (lang === 'cpp') {
    add('cpp');
  } else if (lang === 'html') {
    add('html');
    add('css');
  }

  const recommended = [...picked]
    .map((id) => DOCS_BY_ID.get(id))
    .filter((d): d is OfficialDocLink => d !== undefined);

  return {
    recommended: recommended.length > 0 ? recommended : WORKSPACE_OFFICIAL_DOCS.slice(0, 4),
    all: WORKSPACE_OFFICIAL_DOCS
  };
}
