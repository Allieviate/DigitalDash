/* eslint-env node */
/**
 * Walk imports out from an entry file and return every source file
 * reachable from it.
 *
 * Transitive on purpose. The first sweep that needed this was done by
 * folder - anything under cluster/ was called Track's - which put
 * useShiftPoints.js on Track's side because of where it sits, and
 * reported five tach settings as Track-only when both clusters read
 * all five through that very hook. Reading the import graph is the
 * only way to get the question right.
 *
 * Lifted out of settingsByCluster.test.js when a second sweep needed
 * it. A copy would have been a second thing to keep in step, which
 * is the fossil this project keeps finding.
 *
 * Test-support only: it reads from disk and has no place in a bundle.
 */
const fs = require('fs');
const path = require('path');

const reachableFrom = (entry) => {
  const seen = new Set();
  const stack = [entry];

  while (stack.length) {
    const file = stack.pop();
    if (seen.has(file) || !fs.existsSync(file)) continue;
    seen.add(file);

    const src = fs.readFileSync(file, 'utf8');
    const dir = path.dirname(file);

    for (const m of src.matchAll(/from\s+'(\.[^']+)'/g)) {
      const rel = m[1];
      // Try each extension the project actually uses, plus index files.
      const bases = [rel, path.join(rel, 'index')];
      for (const base of bases) {
        for (const ext of ['.jsx', '.js', '']) {
          const candidate = path.resolve(dir, base + ext);
          if (ext !== '' && fs.existsSync(candidate)) {
            stack.push(candidate);
            break;
          }
        }
      }
    }
  }

  return seen;
};

module.exports = { reachableFrom };
