/**
 * Every setting must be read by something.
 *
 * Five keys were removed when this test was written: performance_mode,
 * warning_sounds, bluetooth_enabled, wifi_enabled and theme_id. All
 * five were stored, sanitised, persisted and migrated, and not one of
 * them was ever read. Removing them broke no test, which is exactly
 * why this file exists - the suite had nothing to say about a setting
 * that does nothing.
 *
 * Two of them were worse than merely dead. wifi_enabled and
 * bluetooth_enabled carried a comment saying they were kept
 * deliberately, as placeholders for functionality that was wanted.
 * That was true when written. By the time they were removed the
 * functionality existed and did not use them: the connectivity rows
 * read the real radios through the backend. A placeholder for
 * something since built another way is a leftover whose comment still
 * argues for keeping it, and the comment is the part that goes stale
 * first.
 *
 * This checks the weaker property - that a reference exists - not that
 * the reference does anything useful. A key read only by the control
 * that sets it still passes here. gauge_visibility and
 * shift_light_style pass today while being read only by the classic
 * cluster, which is not the one in the car; that is a real problem and
 * a separate one, and this test is not the place it gets caught.
 */
const fs = require('fs');
const path = require('path');

const SRC = path.join(__dirname, '..', '..');
const SETTINGS_FILE = path.join(SRC, 'contexts', 'SettingsContext.js');

// Structural, not a preference: it tags the stored blob's shape.
const NOT_A_SETTING = ['version'];

const defaultSettingsKeys = () => {
  const src = fs.readFileSync(SETTINGS_FILE, 'utf8');
  const start = src.indexOf('const DEFAULT_SETTINGS');
  const end = src.indexOf('const SETTING_KEYS');
  expect(start).toBeGreaterThan(-1);
  expect(end).toBeGreaterThan(start);
  const keys = [...src.slice(start, end).matchAll(/^ {2}([a-z_][a-z0-9_]*):/gm)]
    .map((m) => m[1])
    .filter((k) => !NOT_A_SETTING.includes(k));
  // If the block stops parsing, every key silently "passes". Refuse to
  // be that test.
  expect(keys.length).toBeGreaterThan(8);
  return keys;
};

const sourceFiles = () => {
  const out = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== '__tests__' && entry.name !== 'node_modules') walk(full);
      } else if (/\.jsx?$/.test(entry.name) && full !== SETTINGS_FILE) {
        out.push(full);
      }
    }
  };
  walk(SRC);
  return out;
};

/**
 * Comments argue for a key long after the code stops reading it, so a
 * mention in a comment must not count as a reader. Strings holding a
 * `//` are left alone, or a URL would eat the rest of its line.
 */
const stripComments = (text) =>
  text
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .map((line) => line.replace(/(^|[^:])\/\/.*$/, '$1'))
    .join('\n');

describe('no setting is stored without a reader', () => {
  const files = sourceFiles();
  const code = files.map((f) => [f, stripComments(fs.readFileSync(f, 'utf8'))]);

  it.each(defaultSettingsKeys())('%s is read somewhere', (key) => {
    const readers = code
      .filter(([, text]) => text.includes(key))
      .map(([file]) => path.relative(SRC, file));

    expect(readers.length).toBeGreaterThan(0);
  });

  it('finds the files it means to search', () => {
    // A walk that silently returns nothing would pass every case above.
    expect(files.length).toBeGreaterThan(40);
    expect(files.some((f) => f.endsWith(path.join('cluster', 'chrome.jsx')))).toBe(true);
  });

  it('does not count a key named only in a comment', () => {
    const stripped = stripComments(
      ['// theme_id lives here', '/* and warning_sounds here */', 'const x = 1;'].join('\n'),
    );
    expect(stripped).not.toMatch(/theme_id|warning_sounds/);
  });

  it('leaves a url alone when stripping line comments', () => {
    expect(stripComments("const u = 'http://pi.local/api/settings';")).toContain('settings');
  });
});

describe('the theme system is gone', () => {
  it('has no ThemeContext', () => {
    expect(fs.existsSync(path.join(SRC, 'contexts', 'ThemeContext.js'))).toBe(false);
  });

  it('mounts no ThemeProvider', () => {
    // It set data-theme and two custom properties on <html>. Nothing
    // read the context it provided, so the theme could never change
    // from type_r, and :root already holds exactly the type_r values.
    const app = fs.readFileSync(path.join(SRC, 'App.js'), 'utf8');
    expect(app).not.toMatch(/ThemeProvider/);
  });

  it('keeps the accent values that the theme blocks used to set', () => {
    // Removing the provider is only harmless because these survive.
    const css = fs.readFileSync(path.join(SRC, 'index.css'), 'utf8');
    expect(css).toMatch(/--hmi-accent:\s*#DC2626/);
    expect(css).toMatch(/--hmi-accent-glow:\s*0 0 20px rgba\(220, 38, 38, 0\.5\)/);
    expect(css).not.toMatch(/\[data-theme=/);
  });
});
