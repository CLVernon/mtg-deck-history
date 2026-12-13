import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export async function resolve(specifier, context, next) {
  if (specifier.startsWith('.') && !/\.[a-z]+$/i.test(specifier) && context.parentURL) {
    const base = new URL(specifier, context.parentURL);
    for (const ext of ['.ts', '.tsx']) {
      if (existsSync(fileURLToPath(base) + ext)) return next(base.href + ext, context);
    }
  }
  return next(specifier, context);
}
