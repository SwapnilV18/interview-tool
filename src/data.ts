/*
  Seed data: the playable challenges, the question library, sample candidates
  and the developer leaderboard. Copy for the pages lives in content.ts.
  The Worker imports PROBLEM_IDS from here so both sides agree on what exists.
*/
import javaProblemsJson from './shared/java-problems.json'

export type Difficulty = 'Easy' | 'Medium' | 'Hard'

export type TestCase = { id: string; label: string; args: unknown[]; expected: unknown; hidden?: boolean }

export type Problem = {
  id: string
  title: string
  difficulty: Difficulty
  skill: string
  minutes: number
  fn: string
  summary: string
  statement: string[]
  examples: { input: string; output: string; note?: string }[]
  constraints: string[]
  starter: string
  /** A passing solution, used for the sample reports' code playback. */
  solution: string
  tests: TestCase[]
  hints: string[]
  /** Language of the code. 'js' (default) runs in the browser, 'java' runs on the API server. */
  lang?: 'js' | 'java'
  /** Java problems: the Java version that runs the code, for example 'Java 15'. */
  javaVersion?: string
  /** Java problems: the method in class Solution that the tests call. */
  method?: string
  params?: { name: string; type: string }[]
  returns?: string
}

export const PROBLEMS: Problem[] = [
  {
    id: 'merge-windows',
    title: 'Merge booking windows',
    difficulty: 'Easy',
    skill: 'Arrays and sorting',
    minutes: 25,
    fn: 'mergeWindows',
    summary: 'Collapse overlapping calendar bookings into the fewest windows.',
    statement: [
      'A room-booking service stores each booking as a pair [start, end] in minutes since midnight. Bookings arrive in any order and some overlap.',
      'Write mergeWindows(windows) that returns the merged list: overlapping or touching windows become one, and the result is sorted by start.',
    ],
    examples: [
      { input: '[[1,3],[2,6],[8,10],[15,18]]', output: '[[1,6],[8,10],[15,18]]' },
      { input: '[[1,4],[4,5]]', output: '[[1,5]]', note: 'Windows that touch are merged.' },
    ],
    constraints: ['0 ≤ windows.length ≤ 10⁴', 'start ≤ end for every window', 'Do not mutate the input if you can help it'],
    starter: `/**
 * Merge overlapping booking windows.
 * @param {number[][]} windows pairs of [start, end]
 * @returns {number[][]} merged windows, sorted by start
 */
function mergeWindows(windows) {
  // Your code here
  return windows;
}
`,
    solution: `/**
 * Merge overlapping booking windows.
 * @param {number[][]} windows pairs of [start, end]
 * @returns {number[][]} merged windows, sorted by start
 */
function mergeWindows(windows) {
  const sorted = [...windows].sort((a, b) => a[0] - b[0]);
  const out = [];
  for (const [start, end] of sorted) {
    const last = out[out.length - 1];
    if (last && start <= last[1]) {
      last[1] = Math.max(last[1], end);
    } else {
      out.push([start, end]);
    }
  }
  return out;
}
`,
    tests: [
      { id: 't1', label: 'Overlapping pairs', args: [[[1, 3], [2, 6], [8, 10], [15, 18]]], expected: [[1, 6], [8, 10], [15, 18]] },
      { id: 't2', label: 'Touching windows', args: [[[1, 4], [4, 5]]], expected: [[1, 5]] },
      { id: 't3', label: 'Empty input', args: [[]], expected: [] },
      { id: 't4', label: 'Unsorted input', args: [[[5, 7], [1, 2]]], expected: [[1, 2], [5, 7]] },
      { id: 'h1', label: 'Window contains others', args: [[[1, 10], [2, 3], [4, 5]]], expected: [[1, 10]], hidden: true },
      { id: 'h2', label: 'Zero-length window', args: [[[3, 3]]], expected: [[3, 3]], hidden: true },
    ],
    hints: [
      'Sort by start time first. After that, a window can only overlap the one you merged just before it.',
      'Keep the last merged window and extend its end with Math.max when the next start is not after it.',
      'Sorting costs O(n log n); the single pass afterwards is O(n). That is the best you can do here.',
    ],
  },
  {
    id: 'rate-limiter',
    title: 'Sliding-window rate limiter',
    difficulty: 'Medium',
    skill: 'Queues and time windows',
    minutes: 35,
    fn: 'rateLimit',
    summary: 'Decide which API requests to allow inside a rolling time window.',
    statement: [
      'An API gateway allows at most limit requests in any rolling window of windowMs milliseconds. Requests that are refused do not count toward the limit.',
      'Write rateLimit(timestamps, limit, windowMs). timestamps is sorted ascending; return an array of booleans saying whether each request is allowed. A request at time t counts the allowed requests in (t − windowMs, t].',
    ],
    examples: [
      { input: '[0, 100, 200, 300], 3, 1000', output: '[true, true, true, false]' },
      { input: '[0, 500, 1000, 1500], 2, 1000', output: '[true, true, true, true]', note: 'At 1500 the request at 500 has left the window.' },
    ],
    constraints: ['0 ≤ timestamps.length ≤ 10⁵', '1 ≤ limit ≤ 10³', 'Aim for O(n) overall'],
    starter: `/**
 * @param {number[]} timestamps sorted request times in ms
 * @param {number} limit max allowed requests per window
 * @param {number} windowMs window length in ms
 * @returns {boolean[]} whether each request is allowed
 */
function rateLimit(timestamps, limit, windowMs) {
  // Your code here
  return timestamps.map(() => true);
}
`,
    solution: `/**
 * @param {number[]} timestamps sorted request times in ms
 * @param {number} limit max allowed requests per window
 * @param {number} windowMs window length in ms
 * @returns {boolean[]} whether each request is allowed
 */
function rateLimit(timestamps, limit, windowMs) {
  const allowed = [];
  let head = 0;
  return timestamps.map((t) => {
    while (head < allowed.length && allowed[head] <= t - windowMs) head++;
    if (allowed.length - head < limit) {
      allowed.push(t);
      return true;
    }
    return false;
  });
}
`,
    tests: [
      { id: 't1', label: 'Fills the window', args: [[0, 100, 200, 300], 3, 1000], expected: [true, true, true, false] },
      { id: 't2', label: 'Window slides', args: [[0, 500, 1000, 1500], 2, 1000], expected: [true, true, true, true] },
      { id: 't3', label: 'No requests', args: [[], 5, 1000], expected: [] },
      { id: 't4', label: 'Same timestamp', args: [[10, 10, 10], 1, 50], expected: [true, false, false] },
      { id: 'h1', label: 'Window boundary', args: [[0, 999, 1000, 1001], 2, 1000], expected: [true, true, true, false], hidden: true },
      { id: 'h2', label: 'Refused requests do not count', args: [[0, 1, 2, 1000, 1001], 2, 1000], expected: [true, true, false, true, true], hidden: true },
    ],
    hints: [
      'Only allowed requests matter, so keep a list of the times you allowed.',
      'Because timestamps are sorted, the oldest allowed request is always the first to leave the window. A moving head index acts as a queue without shifting the array.',
      'Every allowed timestamp enters and leaves the queue once, so the whole pass is O(n).',
    ],
  },
  {
    id: 'top-words',
    title: 'Most frequent words',
    difficulty: 'Easy',
    skill: 'Hash maps',
    minutes: 20,
    fn: 'topWords',
    summary: 'Rank the words in a support ticket by how often they appear.',
    statement: [
      'Support tickets are tagged by their most common words. Write topWords(text, k) that returns the k most frequent words.',
      'Words are runs of letters, compared case-insensitively and returned in lower case. Break ties alphabetically.',
    ],
    examples: [
      { input: '"the cat and the hat and the bat", 2', output: '["the", "and"]' },
      { input: '"Go go GO stop", 1', output: '["go"]' },
    ],
    constraints: ['0 ≤ text.length ≤ 10⁵', '1 ≤ k ≤ 100', 'Return fewer than k words if there are fewer'],
    starter: `/**
 * @param {string} text
 * @param {number} k
 * @returns {string[]} the k most frequent words
 */
function topWords(text, k) {
  // Your code here
  return [];
}
`,
    solution: `/**
 * @param {string} text
 * @param {number} k
 * @returns {string[]} the k most frequent words
 */
function topWords(text, k) {
  const counts = new Map();
  for (const word of text.toLowerCase().match(/[a-z]+/g) ?? []) {
    counts.set(word, (counts.get(word) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, k)
    .map(([word]) => word);
}
`,
    tests: [
      { id: 't1', label: 'Basic ranking', args: ['the cat and the hat and the bat', 2], expected: ['the', 'and'] },
      { id: 't2', label: 'Ties sort alphabetically', args: ['b a c a b a', 3], expected: ['a', 'b', 'c'] },
      { id: 't3', label: 'Mixed case', args: ['Go go GO stop', 1], expected: ['go'] },
      { id: 'h1', label: 'Empty text', args: ['', 3], expected: [], hidden: true },
      { id: 'h2', label: 'Fewer words than k', args: ['x y z', 5], expected: ['x', 'y', 'z'], hidden: true },
      { id: 'h3', label: 'Punctuation', args: ["Wait, wait... it's fine!", 2], expected: ['wait', 'fine'], hidden: true },
    ],
    hints: [
      'Lower-case the text, then pull words out with a regular expression such as /[a-z]+/g.',
      'Count with a Map, then sort entries by count descending and by word ascending for ties.',
      'Sorting all distinct words is O(u log u). A heap of size k gets you O(u log k) if the interviewer asks.',
    ],
  },
]

export const PROBLEM_IDS = PROBLEMS.map((p) => p.id)

export const getProblem = (id: string | null | undefined) => PROBLEMS.find((p) => p.id === id) ?? PROBLEMS[0]

/* Java challenges. The test cases live in shared/java-problems.json, because the home API
   server runs the tests with Piston. */
export const JAVA_PROBLEMS = (javaProblemsJson as unknown as Problem[]).map((p) => ({ ...p, fn: p.method ?? '', hints: [] as string[] }))

/** A problem from either list (JavaScript in the browser, Java on the server). */
export const getAnyProblem = (id: string | null | undefined) =>
  PROBLEMS.find((p) => p.id === id) ?? JAVA_PROBLEMS.find((p) => p.id === id) ?? PROBLEMS[0]

/* Question library for code tests. `problemId` marks runnable coding questions (Java only today).
   The JavaScript problems in PROBLEMS above power the /demo sample challenge, not code tests. */
export type QuestionType = 'Coding' | 'Debugging' | 'Code review' | 'System design' | 'AI-assisted' | 'Multiple choice'
export type ReviewPoint = {
  /** Short name of the problem. */
  title: string
  /** The code from the diff that causes the problem. */
  problem: string
  /** The corrected code. */
  fix: string
  /** Why the problem happens and why the fix works. */
  explanation: string
}

export type Question = {
  id: string
  title: string
  type: QuestionType
  skill: string
  difficulty: Difficulty
  minutes: number
  languages: string[]
  usedBy: number
  summary: string
  problemId?: string
  /** Code, diff or snippet the candidate reads for this question (code review, debugging). */
  code?: string
  /** Code review questions: what the code must do. Shown above the diff. */
  requirements?: string[]
  /** Multiple choice questions: the choices, the index of the right one and why it is right. */
  choices?: string[]
  answer?: number
  explanation?: string
  /** Model answer for the admin answer key (open questions). */
  answerText?: string
  /** Code review questions: each problem, the bad code, the right code and why. */
  review?: ReviewPoint[]
}

export const QUESTION_TYPES: QuestionType[] = ['Coding', 'Debugging', 'Code review', 'System design', 'AI-assisted', 'Multiple choice']
export const DIFFICULTIES: Difficulty[] = ['Easy', 'Medium', 'Hard']

export const QUESTIONS: Question[] = [
  { id: 'q-java-merge', title: 'Merge booking windows (Java)', type: 'Coding', skill: 'Arrays and sorting', difficulty: 'Easy', minutes: 20, languages: ['Java 15'], usedBy: 320, summary: 'Merge overlapping intervals in Java. The code runs on the home server.', problemId: 'java-merge' },
  { id: 'q-java-rate', title: 'Sliding-window rate limiter (Java)', type: 'Coding', skill: 'Queues and time windows', difficulty: 'Medium', minutes: 30, languages: ['Java 15'], usedBy: 260, summary: 'Allow or refuse requests inside a rolling window in linear time, in Java.', problemId: 'java-rate' },
  { id: 'q-java-words', title: 'Most frequent words (Java)', type: 'Coding', skill: 'Hash maps', difficulty: 'Easy', minutes: 15, languages: ['Java 15'], usedBy: 410, summary: 'Count and rank words with deterministic tie-breaking, in Java.', problemId: 'java-words' },
  { id: 'q-java-bug-max', title: 'Find the bug: highest score', type: 'Debugging', skill: 'Debugging', difficulty: 'Easy', minutes: 8, languages: ['Java 15'], usedBy: 180, summary: 'A short Java loop throws on most inputs. Fix it and run the tests.', problemId: 'java-bug-max' },
  { id: 'q-java-bug-words', title: 'Find the bug: count words', type: 'Debugging', skill: 'Debugging', difficulty: 'Easy', minutes: 8, languages: ['Java 15'], usedBy: 150, summary: 'A short Java method counts words wrong when spaces repeat. Fix it and run the tests.', problemId: 'java-bug-words' },
  { id: 'q-cache', title: 'Fix the leaking LRU cache', type: 'Debugging', skill: 'Data structures', difficulty: 'Medium', minutes: 30, languages: ['TypeScript', 'Java'], usedBy: 964, summary: 'A cache passes its tests but grows without bound in production. Find out why.',
    answerText:
      "The cache has no limit: nothing removes an entry when it is full, so the map grows on every put. The tests pass because they stay under the limit.\nFix: keep a limit and evict on every put. In Java, use a LinkedHashMap with accessOrder = true and override removeEldestEntry to return size() > limit, guarded by a lock. In TypeScript, use a Map plus a doubly linked list, or delete and re-insert the key on every get so the first key is the least recently used.\nAlso check that remove() deletes the entry, that the cache is not a module global kept for every request, and that no listener or timer holds the keys.\nAdd a test that puts limit + 1 entries and checks that the oldest one is gone and the size stays at limit.",
  },
  {
    id: 'q-pr', title: 'Review a Java payments refund pull request', type: 'Code review', skill: 'Code quality', difficulty: 'Medium', minutes: 25, languages: ['Java 15'], usedBy: 731,
    summary: 'Review a pull request that adds partial refunds and a full refund to a Java payments service. Check the code against the requirements and list the problems before it ships.',
    requirements: [
      'Only a payment with status CAPTURED can be refunded. Other payments throw ConflictException.',
      'Refunds can be partial. The sum of all refunds for a payment must never be more than the captured amountCents. A refund over the limit throws ConflictException.',
      'A refund starts as PENDING. The service calls gateway.refund to send the money back, then writes one ledger.record entry, then marks the refund SETTLED and returns it.',
      'If gateway.refund throws GatewayException, the refund is marked FAILED and the caller gets PaymentGatewayException. A FAILED refund moved no money, so it must not count toward the refund limit.',
      'refundAll(paymentId, reason) refunds the remaining amount in one refund. It returns an empty list when the payment is fully refunded.',
      'Two requests for the same payment can run at the same time on different threads. Each captured cent must be refunded at most once, and each real refund must reach the gateway and the ledger exactly once. The gateway accepts an idempotency key with each refund call.',
    ],
    review: [
      {
        title: "The refund limit check has no lock. Two requests can refund more than the payment.",
        problem: `List<Refund> existing = refunds.findByPaymentId(paymentId);
long refunded = existing.stream().mapToLong(Refund::getAmountCents).sum();
if (refunded + amountCents > payment.getAmountCents()) {
  throw new ConflictException("refund exceeds the captured amount");
}

Refund refund = refunds.insert(
    new Refund(paymentId, amountCents, reason, RefundStatus.PENDING));`,
        fix: `// One transaction. Lock the payment row before you read the refunds.
@Transactional
public Refund refundPayment(String paymentId, long amountCents, String reason) {
  Payment payment = payments.findByIdForUpdate(paymentId)   // SELECT ... FOR UPDATE
      .orElseThrow(() -> new NotFoundException("payment"));
  ...
  List<Refund> existing = refunds.findByPaymentId(paymentId);  // reads after the lock
  long refunded = existing.stream().mapToLong(Refund::getAmountCents).sum();
  if (refunded + amountCents > payment.getAmountCents()) {
    throw new ConflictException("refund exceeds the captured amount");
  }
  Refund refund = refunds.insert(
      new Refund(paymentId, amountCents, reason, RefundStatus.PENDING));
  ...
}`,
        explanation: "This is a check-then-act race. Two requests for the same payment run on two threads. Both read the refunds before either request inserts a row. Example: the payment is 100.00 and no refund exists yet. Request A asks for 60.00 and request B asks for 60.00. Both read refunded = 0, both pass the check, both insert. The payment is now refunded 120.00. Fix: start a transaction, lock the payment row with SELECT ... FOR UPDATE (findByIdForUpdate), then read the refunds, check the limit and insert. The second request waits on the lock. When it gets the lock, it reads the new refund row and correctly throws ConflictException.",
      },
      {
        title: "FAILED refunds count toward the limit. One failed refund blocks new refunds.",
        problem: `List<Refund> existing = refunds.findByPaymentId(paymentId);
long refunded = existing.stream().mapToLong(Refund::getAmountCents).sum();`,
        fix: `List<Refund> existing = refunds.findByPaymentId(paymentId);
long refunded = existing.stream()
    .filter(r -> r.getStatus() != RefundStatus.FAILED)
    .mapToLong(Refund::getAmountCents)
    .sum();

// Or do it in the query:
// select amount_cents from refunds
//  where payment_id = ? and status in ('PENDING', 'SETTLED')`,
        explanation: "The gateway failed, so the money never left. Requirement 4 says a FAILED refund must not count, but the stream sums every row, including FAILED. Example: a payment is 100.00. A 100.00 refund fails at the gateway and becomes FAILED. The customer asks again: refunded = 100 and refunded + 100 > 100, so the service throws and the customer can never get a refund. Fix: skip FAILED rows in the sum, in refundPayment and also in refundAll. Count only PENDING and SETTLED refunds.",
      },
      {
        title: "The gateway refund runs before the ledger write, and there is no idempotency key.",
        problem: `Refund refund = refunds.insert(
    new Refund(paymentId, amountCents, reason, RefundStatus.PENDING));

try {
  gateway.refund(payment.getChargeId(), amountCents);
} catch (GatewayException e) {
  refunds.updateStatus(refund.getId(), RefundStatus.FAILED);
  throw new PaymentGatewayException("refund failed", e);
}

ledger.record(payment.getAccountId(), "refund", amountCents, refund.getId());
refunds.updateStatus(refund.getId(), RefundStatus.SETTLED);`,
        fix: `@Transactional
public Refund refundPayment(String paymentId, long amountCents, String reason) {
  ...
  Refund refund = refunds.insert(
      new Refund(paymentId, amountCents, reason, RefundStatus.PENDING));
  try {
    // Send the refund id as the idempotency key.
    gateway.refund(payment.getChargeId(), amountCents, refund.getId());
  } catch (GatewayException e) {
    refunds.updateStatus(refund.getId(), RefundStatus.FAILED);
    throw new PaymentGatewayException("refund failed", e);
  }
  // Ledger row and SETTLED status commit together, or not at all.
  ledger.record(payment.getAccountId(), "refund", amountCents, refund.getId());
  refunds.updateStatus(refund.getId(), RefundStatus.SETTLED);
  return refund.withStatus(RefundStatus.SETTLED);
}`,
        explanation: "After gateway.refund succeeds, the money has left. If ledger.record then throws, the catch block does not run, the transaction rolls back, the refund row is gone or stays PENDING, and the caller gets an error. The caller retries and gateway.refund sends the money a second time, because the call has no idempotency key. Fix: 1) pass the refund id as the idempotency key, so the gateway ignores a repeat for the same refund; 2) write the ledger row and set SETTLED in one database transaction, so both save or neither saves; 3) if the ledger write fails after the gateway call, do not mark the refund FAILED, because the money did move. Retry the ledger write with the same refund id.",
      },
      {
        title: "refundAll computes the remaining amount without a lock, then refundPayment reads again.",
        problem: `List<Refund> existing = refunds.findByPaymentId(paymentId);
long remaining = payment.getAmountCents()
    - existing.stream().mapToLong(Refund::getAmountCents).sum();
if (remaining <= 0) {
  return List.of();
}
return List.of(refundPayment(paymentId, remaining, reason));`,
        fix: `@Transactional
public List<Refund> refundAll(String paymentId, String reason) {
  // Same lock as refundPayment, in the same transaction.
  Payment payment = payments.findByIdForUpdate(paymentId)
      .orElseThrow(() -> new NotFoundException("payment"));
  long remaining = remainingRefundable(payment);   // skips FAILED refunds
  if (remaining <= 0) {
    return List.of();
  }
  // Pass the locked payment in. Do not read it or lock it again.
  return List.of(refundPaymentLocked(payment, remaining, reason));
}`,
        explanation: "Two refundAll calls for the same 100.00 payment both read existing = [] and both compute remaining = 100.00. Each one then calls refundPayment with 100.00. The limit check in refundPayment has no lock either, so both insert a 100.00 refund. The payment is refunded 200.00. Even with a lock in refundPayment, refundAll would read stale data first and then call a method that locks and reads again. Other refundPayment calls between the two reads can change the answer. Fix: lock the payment row once at the start of refundAll, compute the remaining amount from the locked row, and do the refund with that same locked payment in the same transaction. Also skip FAILED refunds in the remaining sum.",
      },
    ],
    code: `diff --git a/src/main/java/com/shop/payments/RefundService.java b/src/main/java/com/shop/payments/RefundService.java
index 10cfeb7..47b1923 100644
--- a/src/main/java/com/shop/payments/RefundService.java
+++ b/src/main/java/com/shop/payments/RefundService.java
@@ -1,32 +1,61 @@
 package com.shop.payments;
 
+import java.util.List;
+
 public class RefundService {
   private final PaymentRepository payments;
   private final RefundRepository refunds;
   private final PaymentGateway gateway;
   private final LedgerClient ledger;
 
   public RefundService(PaymentRepository payments, RefundRepository refunds,
       PaymentGateway gateway, LedgerClient ledger) {
     this.payments = payments;
     this.refunds = refunds;
     this.gateway = gateway;
     this.ledger = ledger;
   }
 
-  public Refund refundPayment(String paymentId, long amountCents) {
+  public Refund refundPayment(String paymentId, long amountCents, String reason) {
     Payment payment = payments.findById(paymentId)
         .orElseThrow(() -> new NotFoundException("payment"));
     if (!"CAPTURED".equals(payment.getStatus())) {
       throw new ConflictException("payment is not captured");
     }
-    if (amountCents <= 0 || amountCents > payment.getAmountCents()) {
+    if (amountCents <= 0) {
       throw new ConflictException("bad amount");
     }
-    Refund refund = refunds.insert(new Refund(paymentId, amountCents, RefundStatus.PENDING));
-    gateway.refund(payment.getChargeId(), amountCents);
+
+    List<Refund> existing = refunds.findByPaymentId(paymentId);
+    long refunded = existing.stream().mapToLong(Refund::getAmountCents).sum();
+    if (refunded + amountCents > payment.getAmountCents()) {
+      throw new ConflictException("refund exceeds the captured amount");
+    }
+
+    Refund refund = refunds.insert(
+        new Refund(paymentId, amountCents, reason, RefundStatus.PENDING));
+
+    try {
+      gateway.refund(payment.getChargeId(), amountCents);
+    } catch (GatewayException e) {
+      refunds.updateStatus(refund.getId(), RefundStatus.FAILED);
+      throw new PaymentGatewayException("refund failed", e);
+    }
+
     ledger.record(payment.getAccountId(), "refund", amountCents, refund.getId());
     refunds.updateStatus(refund.getId(), RefundStatus.SETTLED);
     return refund.withStatus(RefundStatus.SETTLED);
   }
+
+  public List<Refund> refundAll(String paymentId, String reason) {
+    Payment payment = payments.findById(paymentId)
+        .orElseThrow(() -> new NotFoundException("payment"));
+    List<Refund> existing = refunds.findByPaymentId(paymentId);
+    long remaining = payment.getAmountCents()
+        - existing.stream().mapToLong(Refund::getAmountCents).sum();
+    if (remaining <= 0) {
+      return List.of();
+    }
+    return List.of(refundPayment(paymentId, remaining, reason));
+  }
 }
`,
  },
  { id: 'q-feed', title: 'Design a news feed', type: 'System design', skill: 'Distributed systems', difficulty: 'Hard', minutes: 45, languages: ['Any'], usedBy: 1105, summary: 'Fan-out on write or read, ranking, caching and a back-of-envelope estimate.',
    answerText:
      "A strong answer covers these points:\n1) Read path: load the precomputed feed of the user plus the newest posts, and cache hot timelines in Redis with a short TTL.\n2) Write path: fan-out on write (push the post id into each follower's timeline) works for most users. For authors with millions of followers, pull the posts at read time and merge them (hybrid fan-out).\n3) Ranking: score posts by who you follow, affinity, recency and engagement. Keep the candidate set small, then rank it.\n4) Estimate: 10M users, 200 follows each, 2 posts per user and day, 500 reads per user and day gives about 200M timeline writes and 5B reads per day. This needs sharding and caching.\n5) Trade-offs: eventual consistency, ordering, deleted posts (filter them on read) and cursor pagination.",
  },
  { id: 'q-agent', title: 'Ship a CSV importer with an AI assistant', type: 'AI-assisted', skill: 'Working with AI', difficulty: 'Medium', minutes: 40, languages: ['TypeScript', 'Python'], usedBy: 688, summary: 'Use the built-in assistant to build and test an importer; we score the prompts and the review of its output.',
    answerText:
      "A strong answer covers these points:\n1) Prompts: state the CSV rules exactly (quoted fields, commas inside quotes, escaped quotes \"\", newlines inside quotes). Ask for a plan and tests before code, then ask for code in small steps.\n2) Tests: write your own cases for quoted commas, escaped quotes, CRLF, empty lines, header mismatch, wrong column count, a large file, BOM and wrong encoding. Run them. Do not trust the AI code.\n3) Review: check that the parser handles quotes and newlines (split(',') fails), that a bad row gives a clear error, that the file is streamed and not loaded fully in memory, and that inserts are parameterised (no SQL injection).\n4) Report: say which AI parts you kept, changed or rejected, and why.",
  },
  {
    id: 'q-sql', title: 'Monthly active accounts in SQL', type: 'Multiple choice', skill: 'SQL', difficulty: 'Easy', minutes: 6, languages: ['PostgreSQL 15'], usedBy: 1520,
    summary: 'Pick the query that lists each month with the number of distinct accounts that placed an order in it.',
    choices: [
      "SELECT date_trunc('month', ordered_at) AS month, COUNT(*) FROM orders GROUP BY month",
      "SELECT date_trunc('month', ordered_at) AS month, COUNT(DISTINCT account_id) FROM orders GROUP BY month ORDER BY month",
      "SELECT month, COUNT(account_id) FROM orders ORDER BY ordered_at",
      "SELECT COUNT(DISTINCT account_id) FROM orders WHERE ordered_at = date_trunc('month', now())",
    ],
    answer: 1,
    explanation: 'COUNT(DISTINCT account_id) counts each account once per month. GROUP BY month gives one row per month.',
  },
  {
    id: 'q-sql-left', title: 'SQL: customers with no orders', type: 'Multiple choice', skill: 'SQL', difficulty: 'Easy', minutes: 6, languages: ['PostgreSQL 15'], usedBy: 1180,
    summary: 'Pick the query that returns every customer who has never placed an order.',
    choices: [
      'SELECT c.id FROM customers c INNER JOIN orders o ON o.customer_id = c.id WHERE o.id IS NULL',
      'SELECT c.id FROM customers c LEFT JOIN orders o ON o.customer_id = c.id WHERE o.id IS NULL',
      'SELECT c.id FROM customers c LEFT JOIN orders o ON o.customer_id = c.id WHERE o.id IS NOT NULL',
      'SELECT c.id FROM customers c RIGHT JOIN orders o ON o.customer_id = c.id',
    ],
    answer: 1,
    explanation: 'A LEFT JOIN keeps every customer. WHERE o.id IS NULL keeps only the customers with no matching order.',
  },
  { id: 'q-react', title: 'Accessible combobox in React', type: 'Coding', skill: 'Front end', difficulty: 'Hard', minutes: 50, languages: ['TypeScript'], usedBy: 590, summary: 'Build a searchable select with full keyboard support and ARIA roles.',
    answerText:
      "A strong answer covers these points:\n1) Markup: an input with role=\"combobox\", aria-expanded, aria-controls pointing at the listbox, aria-autocomplete=\"list\", and aria-activedescendant pointing at the active option. The list is ul role=\"listbox\" with li role=\"option\" and aria-selected.\n2) Keyboard: ArrowDown and ArrowUp move the active option, Enter selects, Escape closes, Home and End jump to the ends, and Tab closes the list. Typing filters the list.\n3) Focus: focus stays on the input and screen readers announce the active option through aria-activedescendant. A click outside closes the list.\n4) Details: scroll the active option into view, show \"No results\", give each option a stable id, and use buttons or options instead of div with onClick.",
  },
  { id: 'q-flaky', title: 'Stabilise a flaky test suite', type: 'Debugging', skill: 'Testing', difficulty: 'Medium', minutes: 35, languages: ['JavaScript', 'Python'], usedBy: 642, summary: 'Three tests fail one run in ten. Find the shared state and the clock.',
    answerText:
      "A strong answer covers these points:\n1) Shared state: tests share one object, one database row, one cache or a module-level global, so one test changes what the next test sees. Run each test alone and in a random order to prove it.\n2) The clock: Date.now(), timezone, sleep(100) and real network or database calls make tests depend on time and load. Replace sleeps with waiting for the real condition.\n3) Fix: build fresh data per test, reset globals between tests, inject a fake clock, use a fixed random seed, and isolate the database with a new schema or a rollback per test.\n4) Check: run the suite 100 times and in random order.",
  },
  {
    id: 'q-big-o', title: 'Complexity fundamentals', type: 'Multiple choice', skill: 'Algorithms', difficulty: 'Easy', minutes: 10, languages: ['Any'], usedBy: 2860,
    summary: 'A Java method loops over a sorted array. Inside the loop it runs a binary search on the same array. Pick the tight worst-case time complexity.',
    choices: ['O(n)', 'O(n log n)', 'O(log n)', 'O(n^2)'],
    answer: 1,
    explanation: 'The loop runs n times. Each binary search costs O(log n). Total: O(n log n). O(n^2) is too loose, and O(n) is wrong on every input.',
  },
  { id: 'q-k8s', title: 'Roll back a bad deploy', type: 'Debugging', skill: 'DevOps', difficulty: 'Hard', minutes: 40, languages: ['Bash', 'YAML'], usedBy: 402, summary: 'A canary is failing health checks. Read the logs, find the config drift, recover.',
    answerText:
      "A strong answer covers these points:\n1) Read the logs and events: kubectl describe pod and kubectl logs --previous show why the health checks fail.\n2) Compare the running config with the last good release: ConfigMap, Secret, env vars, resource limits and the image tag. The canary has config drift: a new value the app cannot start with.\n3) Roll back now: kubectl rollout undo deployment/<name>, or deploy the previous image tag. Watch kubectl rollout status and the health endpoint until the canary is healthy again.\n4) After the rollback: fix the config in Git, add a check that catches the bad value, and compare the config hash of the canary with the last good release.",
  },
  { id: 'q-graph', title: 'Shortest delivery route', type: 'Coding', skill: 'Graphs', difficulty: 'Hard', minutes: 45, languages: ['JavaScript', 'Python', 'Java', 'C++'], usedBy: 877, summary: 'Dijkstra with time windows on a small city map.',
    answerText:
      "A strong answer covers these points:\n1) Model the city as a graph: nodes are stops and edges are roads with a travel time. Each order has a time window [open, close] and a service time.\n2) Use Dijkstra with the state (node, arrival time). The priority queue pops the smallest arrival time. For each edge, arrival = time + travel time. If arrival is after the window close, skip that edge. If arrival is before the window open, wait until the window open.\n3) Keep the best arrival time per node and skip a state that is not better.\n4) Time: O((V + E) log V) with a binary heap. Show a small example with one tight window and the wait step.",
  },
  { id: 'q-api', title: 'Design a webhook delivery service', type: 'System design', skill: 'APIs', difficulty: 'Medium', minutes: 40, languages: ['Any'], usedBy: 533, summary: 'Retries, idempotency, signing and what happens when a receiver is down for a day.',
    answerText:
      "A strong answer covers these points:\n1) Store: write the event and a webhook row in one database transaction (outbox), then a worker sends the rows.\n2) Send: a POST with a HMAC-SHA256 signature over the timestamp and the body, an event id and a timestamp. The receiver checks the signature and rejects old timestamps.\n3) Retries: exponential backoff with jitter (for example 1 min, 5 min, 30 min, 2 h, 6 h), then a dead-letter table after N tries. Send the same event id on every try so the receiver can ignore repeats.\n4) Receiver down for a day: keep the events in the queue and keep retrying. Let the receiver replay events by id from the API. Old events must not block new ones: use a queue per receiver or a rate limit.\n5) Ops: log each attempt, show delivery status, allow manual retry and replay, and alert on a high failure rate.",
  },
  { id: 'q-prompt', title: 'Review an AI-written migration', type: 'AI-assisted', skill: 'Working with AI', difficulty: 'Hard', minutes: 30, languages: ['SQL', 'TypeScript'], usedBy: 371, summary: 'An assistant wrote a schema migration. Decide what to keep, fix and refuse.',
    answerText:
      "A strong answer covers these points:\n1) Locks and downtime: check each statement against the table size and the Postgres 15 lock rules. ADD COLUMN with a default can rewrite the table, and a new NOT NULL constraint scans it. Use ADD CONSTRAINT ... NOT VALID then VALIDATE CONSTRAINT, and CREATE INDEX CONCURRENTLY, to avoid long locks.\n2) Backfill: update old rows in batches, not in one large UPDATE, so the migration does not block writes.\n3) Rollback: write and test the down migration. Check that existing data fits the new type before the change.\n4) AI output: check each statement against the Postgres 15 docs and run the migration on a copy with production-size data. Keep what is correct, fix what locks, and reject anything that drops data or cannot roll back.",
  },
  {
    id: 'q-security', title: 'Spot the injection', type: 'Multiple choice', skill: 'Security', difficulty: 'Medium', minutes: 12, languages: ['Any'], usedBy: 1290,
    summary: 'The email comes from the HTTP request. Pick the query that is safe from SQL injection.',
    choices: [
      `SELECT id FROM users WHERE email = '" + email + "'`,
      'SELECT id FROM users WHERE email = $1  (email is passed as a query parameter)',
      `SELECT id FROM users WHERE email = '" + email.replace("'", "") + "'`,
      `SELECT id FROM users WHERE email = " + email`,
    ],
    answer: 1,
    explanation: 'Query parameters ($1) send the value apart from the SQL text, so the input cannot change the query. Concatenation allows injection. Removing quotes by hand is not safe either: an attacker can use a backslash to escape the quote.',
  },
]

/* Sample candidates. Their code playback is built from the problem's solution. */
export type CandidateStatus = 'Invited' | 'In progress' | 'Completed' | 'Advanced' | 'Rejected'
export type Candidate = {
  id: string
  name: string
  email: string
  role: string
  problemId: string
  status: CandidateStatus
  score: number | null
  submittedAt: string | null
  durationMin: number | null
  skills: { name: string; score: number }[]
  passed: string[]
  ai: { prompts: number; accepted: number; summary: string }
  integrity: { pastes: number; pastedChars: number; tabSwitches: number }
  notes?: string
}

export const CANDIDATES: Candidate[] = [
  {
    id: 'c-amara', name: 'Amara Okafor', email: 'amara.okafor@example.com', role: 'Senior backend engineer', problemId: 'rate-limiter', status: 'Completed', score: 94, submittedAt: '2026-11-10T16:42:00Z', durationMin: 28,
    skills: [{ name: 'Correctness', score: 100 }, { name: 'Efficiency', score: 95 }, { name: 'Code quality', score: 90 }, { name: 'Working with AI', score: 88 }],
    passed: ['t1', 't2', 't3', 't4', 'h1', 'h2'], ai: { prompts: 2, accepted: 0, summary: 'Asked about the boundary rule, then wrote the queue herself.' }, integrity: { pastes: 0, pastedChars: 0, tabSwitches: 1 },
  },
  {
    id: 'c-lucas', name: 'Lucas Ferreira', email: 'lucas.f@example.com', role: 'Senior backend engineer', problemId: 'rate-limiter', status: 'Advanced', score: 86, submittedAt: '2026-11-09T19:05:00Z', durationMin: 33,
    skills: [{ name: 'Correctness', score: 83 }, { name: 'Efficiency', score: 90 }, { name: 'Code quality', score: 85 }, { name: 'Working with AI', score: 92 }],
    passed: ['t1', 't2', 't3', 't4', 'h1'], ai: { prompts: 4, accepted: 1, summary: 'Used the assistant to draft tests, reviewed and corrected one off-by-one.' }, integrity: { pastes: 1, pastedChars: 64, tabSwitches: 0 }, notes: 'Strong on trade-offs in the follow-up. Move to system design.',
  },
  {
    id: 'c-mei', name: 'Mei Lin', email: 'mei.lin@example.com', role: 'Full-stack engineer', problemId: 'merge-windows', status: 'Completed', score: 100, submittedAt: '2026-11-11T09:12:00Z', durationMin: 14,
    skills: [{ name: 'Correctness', score: 100 }, { name: 'Efficiency', score: 100 }, { name: 'Code quality', score: 96 }, { name: 'Working with AI', score: 80 }],
    passed: ['t1', 't2', 't3', 't4', 'h1', 'h2'], ai: { prompts: 0, accepted: 0, summary: 'Did not open the assistant.' }, integrity: { pastes: 0, pastedChars: 0, tabSwitches: 0 },
  },
  {
    id: 'c-jonah', name: 'Jonah Weiss', email: 'jonah.weiss@example.com', role: 'Full-stack engineer', problemId: 'merge-windows', status: 'Completed', score: 67, submittedAt: '2026-11-08T14:30:00Z', durationMin: 25,
    skills: [{ name: 'Correctness', score: 67 }, { name: 'Efficiency', score: 70 }, { name: 'Code quality', score: 72 }, { name: 'Working with AI', score: 55 }],
    passed: ['t1', 't3', 't4', 'h2'], ai: { prompts: 6, accepted: 3, summary: 'Accepted three suggestions without running them; missed touching windows.' }, integrity: { pastes: 3, pastedChars: 410, tabSwitches: 4 },
  },
  {
    id: 'c-sofia', name: 'Sofía Ramírez', email: 'sofia.ramirez@example.com', role: 'Data engineer', problemId: 'top-words', status: 'Rejected', score: 50, submittedAt: '2026-11-07T11:18:00Z', durationMin: 20,
    skills: [{ name: 'Correctness', score: 50 }, { name: 'Efficiency', score: 60 }, { name: 'Code quality', score: 64 }, { name: 'Working with AI', score: 70 }],
    passed: ['t1', 't3', 'h1'], ai: { prompts: 2, accepted: 1, summary: 'Asked for the regular expression, forgot tie-breaking.' }, integrity: { pastes: 1, pastedChars: 22, tabSwitches: 2 }, notes: 'Close. Worth a second look for the junior opening.',
  },
  {
    id: 'c-dev', name: 'Dev Patel', email: 'dev.patel@example.com', role: 'Data engineer', problemId: 'top-words', status: 'In progress', score: null, submittedAt: null, durationMin: null,
    skills: [], passed: [], ai: { prompts: 1, accepted: 0, summary: 'Session in progress.' }, integrity: { pastes: 0, pastedChars: 0, tabSwitches: 0 },
  },
  {
    id: 'c-hana', name: 'Hana Sato', email: 'hana.sato@example.com', role: 'Senior backend engineer', problemId: 'rate-limiter', status: 'Invited', score: null, submittedAt: null, durationMin: null,
    skills: [], passed: [], ai: { prompts: 0, accepted: 0, summary: 'Not started.' }, integrity: { pastes: 0, pastedChars: 0, tabSwitches: 0 },
  },
  {
    id: 'c-kwame', name: 'Kwame Mensah', email: 'kwame.mensah@example.com', role: 'Full-stack engineer', problemId: 'merge-windows', status: 'Advanced', score: 92, submittedAt: '2026-11-06T17:50:00Z', durationMin: 19,
    skills: [{ name: 'Correctness', score: 100 }, { name: 'Efficiency', score: 90 }, { name: 'Code quality', score: 84 }, { name: 'Working with AI', score: 94 }],
    passed: ['t1', 't2', 't3', 't4', 'h1', 'h2'], ai: { prompts: 3, accepted: 1, summary: 'Asked for edge cases, wrote a guard for empty input from the reply.' }, integrity: { pastes: 0, pastedChars: 0, tabSwitches: 1 },
  },
]

export const ROLES = ['Senior backend engineer', 'Full-stack engineer', 'Data engineer', 'Front-end engineer', 'Platform engineer']

/* Developers page: weekly leaderboard and upcoming events. */
export const LEADERBOARD = [
  { handle: 'quietloop', country: 'Poland', solved: 148, streak: 41, points: 9820 },
  { handle: 'mint_rook', country: 'Kenya', solved: 139, streak: 36, points: 9410 },
  { handle: 'nullpilot', country: 'Brazil', solved: 131, streak: 12, points: 8975 },
  { handle: 'heapsort', country: 'Japan', solved: 127, streak: 58, points: 8790 },
  { handle: 'lambda_lin', country: 'Canada', solved: 118, streak: 20, points: 8240 },
  { handle: 'ferrous', country: 'Germany', solved: 112, streak: 9, points: 7960 },
]

export const EVENTS = [
  { id: 'ev-1', title: 'November sprint: twelve problems in twelve days', date: '2026-11-18', kind: 'Contest', seats: 4200 },
  { id: 'ev-2', title: 'Live: pairing with an AI assistant without losing the plot', date: '2026-11-25', kind: 'Workshop', seats: 600 },
  { id: 'ev-3', title: 'Mock interview night for new grads', date: '2026-12-03', kind: 'Meetup', seats: 250 },
]
