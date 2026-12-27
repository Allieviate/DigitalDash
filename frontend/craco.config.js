// craco.config.js
const path = require("path");
require("dotenv").config();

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
