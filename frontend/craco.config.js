// craco.config.js
const path = require("path");
const { execSync } = require("child_process");
require("dotenv").config();

/*
 * What build the dash is actually running.
 *
 * The owner asked for this after spending an evening unable to tell
 * whether a pull had reached the Pi: "I don't know if it got pushed
 * through or not." Checking it from a terminal meant git commands
 * over VNC on a car dashboard, which is not a thing anyone should
 * have to do to answer "am I on the latest".
 *
 * Read here, at build time, because that is the only moment that
 * knows. The bundle on the Pi is a folder of static files with no
 * git history beside it, so anything read at runtime would describe
 * the machine rather than the build. Baked in, it travels with the
 * files it describes.
 *
 * Every one of these degrades to a plain "unknown" rather than
 * throwing: a build outside a git checkout is a perfectly good
 * build, and it must not fail because it cannot name itself.
 */
const git = (cmd) => {
  try {
    return execSync(`git ${cmd}`, { cwd: __dirname, stdio: ["ignore", "pipe", "ignore"] })
      .toString().trim();
  } catch {
    return "";
  }
};

const BUILD_INFO = {
  version: require("./package.json").version || "0.0.0",
  builtAt: new Date().toISOString(),
  commit: git("rev-parse --short HEAD") || "unknown",
  branch: git("rev-parse --abbrev-ref HEAD") || "unknown",
  commitAt: git("log -1 --format=%cI") || "",
};

/*
 * The visual-edits and health-check plugins that used to load here
 * came from the platform that first scaffolded this project, and both
 * are gone.
 *
 * visual-edits was not merely unused. It ran on the dev server, read a
 * code-server password out of /etc/supervisor/conf.d, allowed CORS
 * from emergent.sh and emergentagent.com, and exposed middleware that
 * wrote to source files and committed them with execSync under
 * support@emergent.sh. That is remote write access to this repo,
 * configured for a service this project does not use.
 *
 * It was active in `npm start` and in the test runner - NODE_ENV is
 * not "production" in either - which is where the x-file-name and
 * x-line-number attributes on every element came from. Only `npm run
 * build`, which is what the Pi runs, escaped it.
 *
 * health-check was a webpack compilation-status reporter for that same
 * platform to poll, off unless ENABLE_HEALTH_CHECK was set.
 */

const webpackConfig = {
  eslint: {
    configure: {
      extends: ["plugin:react-hooks/recommended"],
      rules: {
        "react-hooks/rules-of-hooks": "error",
        "react-hooks/exhaustive-deps": "warn",
      },
    },
  },
  webpack: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
    configure: (webpackConfig) => {
      /* Injected rather than written to a file, so nothing has to be
         generated before a build and nothing can go stale on disk. */
      const { DefinePlugin } = require("webpack");
      webpackConfig.plugins = webpackConfig.plugins || [];
      webpackConfig.plugins.push(
        new DefinePlugin({
          'process.env.REACT_APP_BUILD_INFO': JSON.stringify(JSON.stringify(BUILD_INFO)),
        }),
      );

      // Fewer watched directories, so the dev server is not rebuilding
      // on things that never affect the bundle.
      webpackConfig.watchOptions = {
        ...webpackConfig.watchOptions,
        ignored: [
          '**/node_modules/**',
          '**/.git/**',
          '**/build/**',
          '**/dist/**',
          '**/coverage/**',
          '**/public/**',
        ],
      };
      return webpackConfig;
    },
  },
};

module.exports = webpackConfig;
