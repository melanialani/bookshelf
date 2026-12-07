// Minimal in-browser test harness (no build step, no dependencies).

const registry = [];
let currentSuite = '';

export function suite(name) {
  currentSuite = name;
}

/** kind: 'positive' (expected use) or 'negative' (invalid input, errors, edge cases) */
export function test(name, kind, fn) {
  if (!['positive', 'negative'].includes(kind)) throw new Error(`Test "${name}" needs kind positive|negative`);
  registry.push({ suite: currentSuite, name, kind, fn });
}

const show = (value) => {
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
};

export const assert = {
  ok(value, message = 'expected truthy value') {
    if (!value) throw new Error(message);
  },
  equal(actual, expected, message = '') {
    if (actual !== expected) throw new Error(`${message} expected ${show(expected)}, got ${show(actual)}`.trim());
  },
  deepEqual(actual, expected, message = '') {
    if (show(actual) !== show(expected)) throw new Error(`${message} expected ${show(expected)}, got ${show(actual)}`.trim());
  },
  throws(fn, pattern) {
    try {
      fn();
    } catch (error) {
      if (pattern && !pattern.test(error.message)) throw new Error(`threw "${error.message}", expected ${pattern}`);
      return;
    }
    throw new Error('expected function to throw');
  },
  async rejects(fn, pattern) {
    try {
      await fn();
    } catch (error) {
      if (pattern && !pattern.test(error.message)) throw new Error(`rejected with "${error.message}", expected ${pattern}`);
      return;
    }
    throw new Error('expected promise to reject');
  },
};

export async function runAll({ beforeEach } = {}) {
  const results = [];
  for (const entry of registry) {
    const started = performance.now();
    try {
      // eslint-disable-next-line no-await-in-loop
      if (beforeEach) await beforeEach(entry);
      // eslint-disable-next-line no-await-in-loop
      await entry.fn();
      results.push({ ...entry, pass: true, ms: performance.now() - started });
    } catch (error) {
      results.push({ ...entry, pass: false, error: error.message || String(error), ms: performance.now() - started });
    }
  }
  return results;
}
