/*
 * Nothing calls the backend at a bare path.
 *
 * AboutTab did, and it was the only file in the tree that did. In
 * the container the bundle and the backend share an origin, so a
 * bare '/api/...' resolves correctly and every test passed. On the
 * Pi the kiosk serves the built bundle while the backend listens on
 * :8001, so the request went nowhere and the whole System section of
 * the About page came back empty.
 *
 * The owner spotted it immediately, because the two sections that
 * still worked were exactly the two that need no network: the
 * application info is baked into the bundle at build time, and the
 * canvas size is a setting.
 *
 * This is a property, not a fix for one file: every future component
 * that talks to the backend has the same trap waiting, and it is
 * invisible in development.
 */

const fs = require('fs');
const path = require('path');

/* Three levels, not two.
 *
 * __dirname is src/components/hmi/__tests__, so '..','..' lands on
 * src/components - a third of the tree. The sweep still found 40+
 * files and still found AboutTab, so every canary below passed while
 * contexts/, cluster/ and hooks/ were never looked at. The only
 * reason it surfaced is that the direct read of AboutTab built its
 * path from the same constant and threw ENOENT. */
const SRC = path.join(__dirname, '..', '..', '..');

const walk = (dir, out = []) => {
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    if (name === 'node_modules' || name === '__tests__') continue;
    const st = fs.statSync(full);
    if (st.isDirectory()) walk(full, out);
    else if (/\.(js|jsx)$/.test(name)) out.push(full);
  }
  return out;
};

const strip = (s) => s
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
  .replace(/^\s*\/\/.*$/gm, '');

const files = walk(SRC);

describe('the sweep can actually fail', () => {
  it('found a real number of source files', () => {
    expect(files.length).toBeGreaterThan(40);
  });

  /* Counting files is not enough: a sweep rooted one directory too
     deep still clears 40. It has to be shown reaching every part of
     the tree that talks to the backend. */
  it('reaches every top-level area, not just components', () => {
    const rel = files.map((f) => path.relative(SRC, f));
    for (const area of ['components', 'contexts', 'cluster', 'hooks']) {
      expect(rel.some((r) => r.startsWith(area + path.sep))).toBe(true);
    }
  });

  it('reaches the context that does most of the polling', () => {
    expect(files.some((f) => f.endsWith('VehicleDataContext.js'))).toBe(true);
  });

  it('found the file this rule came from', () => {
    expect(files.some((f) => f.endsWith('AboutTab.jsx'))).toBe(true);
  });

  it('would notice a bare path if one existed', () => {
    const planted = strip("axios.get('/api/thing')");
    expect(planted).toMatch(/axios\s*\.\s*(get|post|put|delete)\(\s*['"`]\/api\//);
  });
});

describe('every backend call goes through API_URL', () => {
  it('no file calls axios on a bare /api path', () => {
    const offenders = [];
    for (const f of files) {
      const code = strip(fs.readFileSync(f, 'utf8'));
      if (/axios\s*\.\s*(get|post|put|delete)\(\s*['"`]\/api\//.test(code)) {
        offenders.push(path.relative(SRC, f));
      }
    }
    expect(offenders).toEqual([]);
  });

  it('no file fetches a bare /api path either', () => {
    const offenders = [];
    for (const f of files) {
      const code = strip(fs.readFileSync(f, 'utf8'));
      if (/\bfetch\(\s*['"`]\/api\//.test(code)) {
        offenders.push(path.relative(SRC, f));
      }
    }
    expect(offenders).toEqual([]);
  });

  /* The file that taught us, checked directly as well as by sweep -
     so this keeps meaning something even if the sweep is ever
     narrowed. */
  it('AboutTab uses API_URL for both of its calls', () => {
    const code = strip(
      fs.readFileSync(path.join(SRC, 'components', 'hmi', 'AboutTab.jsx'), 'utf8')
    );
    expect(code).toMatch(/import\s*\{[^}]*API_URL[^}]*\}\s*from/);
    const calls = code.match(/axios\.get\(/g) || [];
    expect(calls.length).toBe(2);
    expect((code.match(/\$\{API_URL\}\/api\//g) || []).length).toBe(2);
  });
});
