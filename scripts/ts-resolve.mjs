import { existsSync, statSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

function tryResolveTs(url) {
  if (!url.startsWith('file:')) return null;
  const path = fileURLToPath(url);
  if (existsSync(path) && statSync(path).isFile()) return url;
  if (existsSync(`${path}.ts`)) return pathToFileURL(`${path}.ts`).href;
  if (existsSync(`${path}.tsx`)) return pathToFileURL(`${path}.tsx`).href;
  return null;
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    try {
      return nextResolve(specifier, context);
    } catch (err) {
      if (
        (specifier.startsWith('./') || specifier.startsWith('../')) &&
        context.parentURL
      ) {
        const candidate = tryResolveTs(new URL(specifier, context.parentURL).href);
        if (candidate) {
          return nextResolve(candidate, context);
        }
      }
      throw err;
    }
  },
});
