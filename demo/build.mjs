/**
 * Builds the web demo: node build.mjs
 *
 * The crowd engine is the app's own code, read from ../src. To take it from another
 * branch, set LIVE_CITY_APP to a checkout of it. Needs `npm install` here once.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const here = path.dirname(fileURLToPath(import.meta.url));
const app = path.resolve(here, process.env.LIVE_CITY_APP ?? '..', 'src');

const appModules = {
  name: 'live-city-app',
  setup(b) {
    b.onResolve({ filter: /^@app\// }, (args) => ({ path: path.join(app, `${args.path.slice(5)}.ts`) }));
    b.onLoad({ filter: /focus-zones\/focus-zones\.ts$/ }, async (args) => ({
      contents: `${await readFile(args.path, 'utf8')}\nexport { blurField, dilateField };\n`,
      loader: 'ts',
    }));
  },
};

const common = {
  bundle: true, format: 'esm', minify: true, target: 'safari16', legalComments: 'none',
  plugins: [appModules], absWorkingDir: here, logLevel: 'info',
};
await build({ ...common, entryPoints: ['src/worker.ts'], outfile: 'worker.js' });
await build({ ...common, entryPoints: ['src/main.ts'], outfile: 'app.js', external: ['./vendor/*'] });
