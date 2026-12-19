import { readFileSync } from 'node:fs'

/*
  Java test runs on the home server.

  Candidate code is wrapped into one Java file: a small harness class (it calls
  the method for each test case and prints the JSON result of each call), then
  the candidate's own code. Piston (a sandboxed code runner in Docker) compiles
  and runs that file. The Java package in Piston is Java 15, so the problems
  say "Java 15" and the starter code uses only Java 15 features.
*/

const PISTON_URL = (process.env.PISTON_URL || 'http://piston:2000').replace(/\/+$/, '')
const JAVA_VERSION = (process.env.PISTON_JAVA_VERSION || '15').trim()
const MAX_CODE = 20000
const RUN_TIMEOUT_MS = 4000
const COMPILE_TIMEOUT_MS = 15000

export class JavaRunError extends Error {
  constructor(message, status = 500) {
    super(message)
    this.status = status
  }
}

/* The JSON is shared with the app (src/shared/java-problems.json). The Docker image copies it next to this file; a local run reads it from the repo. */
function loadProblems() {
  for (const rel of ['./java-problems.json', '../../src/shared/java-problems.json']) {
    try {
      return JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'))
    } catch {
      /* try the next path */
    }
  }
  throw new Error('java-problems.json is missing. Copy src/shared/java-problems.json to server/src/.')
}

export const JAVA_PROBLEMS = loadProblems()
export const findJavaProblem = (id) => JAVA_PROBLEMS.find((p) => p.id === id)

export function javaLimits() {
  return { maxCode: MAX_CODE }
}

const javaString = (s) =>
  '"' +
  String(s)
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r')
    .replace(/\t/g, '\\t') +
  '"'

/** A JSON value as a Java literal of the given declared type. */
function javaLiteral(type, value) {
  if (type.endsWith('[]')) {
    const inner = type.slice(0, -2)
    if (!Array.isArray(value)) throw new JavaRunError(`Test input for ${type} must be an array.`, 500)
    if (value.length === 0) return `new ${type} {}`
    return `new ${type} { ${value.map((v) => javaLiteral(inner, v)).join(', ')} }`
  }
  switch (type) {
    case 'int':
      return String(Math.trunc(Number(value)))
    case 'long':
      return `${Math.trunc(Number(value))}L`
    case 'double':
      return String(Number(value))
    case 'boolean':
      return value ? 'true' : 'false'
    case 'char':
      return `'${String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`
    case 'String':
      return javaString(value)
    default:
      throw new JavaRunError(`Unsupported parameter type ${type}.`, 500)
  }
}

const HARNESS = `class Main {
    static String quote(String s) {
        StringBuilder sb = new StringBuilder("\\"");
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (c == '"' || c == '\\\\') sb.append('\\\\').append(c);
            else if (c == '\\n') sb.append("\\\\n");
            else if (c == '\\r') sb.append("\\\\r");
            else if (c == '\\t') sb.append("\\\\t");
            else if (c < 32) sb.append(String.format("\\\\u%04x", (int) c));
            else sb.append(c);
        }
        return sb.append('"').toString();
    }
    static String json(Object o) {
        if (o == null) return "null";
        if (o instanceof String) return quote((String) o);
        if (o instanceof Character) return quote(String.valueOf(o));
        if (o instanceof Boolean) return String.valueOf(o);
        if (o instanceof Float || o instanceof Double) {
            double d = ((Number) o).doubleValue();
            if (d == Math.rint(d) && Math.abs(d) < 1e15) return String.valueOf((long) d);
            return String.valueOf(d);
        }
        if (o instanceof Number) return String.valueOf(o);
        if (o.getClass().isArray()) {
            StringBuilder sb = new StringBuilder("[");
            int n = java.lang.reflect.Array.getLength(o);
            for (int i = 0; i < n; i++) {
                if (i > 0) sb.append(',');
                sb.append(json(java.lang.reflect.Array.get(o, i)));
            }
            return sb.append(']').toString();
        }
        if (o instanceof Iterable) {
            StringBuilder sb = new StringBuilder("[");
            boolean first = true;
            for (Object x : (Iterable<?>) o) {
                if (!first) sb.append(',');
                first = false;
                sb.append(json(x));
            }
            return sb.append(']').toString();
        }
        return quote(String.valueOf(o));
    }
    static String describe(Throwable e) {
        String msg = e.getMessage();
        return e.getClass().getSimpleName() + (msg == null || msg.isEmpty() ? "" : ": " + msg);
    }
    public static void main(String[] args) {
`

const IMPORTS = 'import java.util.*;\nimport java.util.stream.*;\nimport java.util.function.*;\nimport java.math.*;\n'

/**
 * Builds the Java file sent to Piston: fixed imports, the harness class with
 * one call per test, then the candidate code (its own import lines removed,
 * because imports must stand at the top of a Java file).
 */
export function buildJavaSource(problem, code) {
  const { method, params, tests } = problem
  const candidate = code
    .split(/\r?\n/)
    .filter((line) => !/^\s*(import|package)\s/.test(line))
    .join('\n')
  const lines = [IMPORTS, HARNESS]
  tests.forEach((t, i) => {
    if (t.args.length !== params.length) throw new JavaRunError(`Test ${t.id} has the wrong number of inputs.`, 500)
    const args = t.args.map((arg, k) => javaLiteral(params[k].type, arg)).join(', ')
    lines.push('        try {')
    lines.push(`            Object r${i} = Solution.${method}(${args});`)
    lines.push(`            System.out.println("__T__\\t${t.id}\\t" + json(r${i}));`)
    lines.push('        } catch (Throwable e) {')
    lines.push(`            System.out.println("__T__\\t${t.id}\\t!ERR " + describe(e));`)
    lines.push('        }')
  })
  lines.push('    }')
  lines.push('}')
  lines.push(candidate)
  return lines.join('\n')
}

/** JSON text in a stable shape, so [1,2] matches [ 1, 2 ] and true matches true. */
function canonical(text) {
  try {
    return JSON.stringify(JSON.parse(text))
  } catch {
    return String(text).trim()
  }
}

function failedTests(tests, error, extra = {}) {
  return tests.map((t) => ({
    id: t.id,
    label: t.label,
    pass: false,
    got: '',
    expected: JSON.stringify(t.expected),
    error,
    ms: 0,
    ...extra,
  }))
}

/**
 * Compiles and runs candidate Java code for one problem against all its tests.
 * Returns { results, logs, error?, timedOut?, ms }. Transport and config
 * problems throw JavaRunError.
 */
export async function runJava(problem, code) {
  const { tests } = problem
  const source = buildJavaSource(problem, code)
  const started = Date.now()
  let res
  try {
    res = await fetch(`${PISTON_URL}/api/v2/execute`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        language: 'java',
        version: JAVA_VERSION,
        files: [{ name: 'Main.java', content: source }],
        compile_timeout: COMPILE_TIMEOUT_MS,
        run_timeout: RUN_TIMEOUT_MS,
        compile_cpu_time: COMPILE_TIMEOUT_MS,
        run_cpu_time: RUN_TIMEOUT_MS,
        run_memory_limit: 256 * 1024 * 1024,
      }),
      signal: AbortSignal.timeout(30000),
    })
  } catch (err) {
    console.error('Piston is not reachable:', err?.message || err)
    throw new JavaRunError('The Java runner is not reachable. Ask the interviewer to check the home server.', 503)
  }
  const data = await res.json().catch(() => null)
  if (!res.ok || !data) {
    const msg = data && typeof data.message === 'string' ? data.message : `The Java runner answered ${res.status}.`
    console.error('Piston error:', msg)
    throw new JavaRunError(`The Java runner could not run the code: ${msg}`, 502)
  }
  const ms = Date.now() - started
  const compile = data.compile
  if (compile && (compile.code !== 0 || (compile.stderr || '').trim())) {
    const text = ((compile.stderr || '') + (compile.stdout || '')).trim()
    return {
      results: failedTests(tests, 'Did not compile'),
      logs: [],
      error: `Compile error:\n${text.split('\n').slice(0, 14).join('\n')}`,
      ms,
    }
  }
  const run = data.run || {}
  if (run.status === 'TO' || (run.signal && run.code == null)) {
    return {
      results: failedTests(tests, 'Time limit exceeded'),
      logs: [],
      error: `Time limit exceeded: your code ran for more than ${RUN_TIMEOUT_MS / 1000} s. Look for a loop that never ends.`,
      timedOut: true,
      ms,
    }
  }
  const out = new Map()
  for (const line of String(run.stdout || '').split('\n')) {
    const m = /^__T__\t([^\t]+)\t(.*)$/.exec(line.trim())
    if (m) out.set(m[1], m[2])
  }
  const results = tests.map((t) => {
    const raw = out.get(t.id)
    const expected = JSON.stringify(t.expected)
    if (raw === undefined) {
      return { id: t.id, label: t.label, pass: false, got: '', expected, error: 'The test did not finish. Check that the method returns a value.', ms: 0 }
    }
    if (raw.startsWith('!ERR ')) {
      return { id: t.id, label: t.label, pass: false, got: '', expected, error: raw.slice(5), ms: 0 }
    }
    return { id: t.id, label: t.label, pass: canonical(raw) === canonical(expected), got: raw, expected, ms: 0 }
  })
  return { results, logs: [], ms }
}
