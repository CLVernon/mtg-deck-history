// Lets `node --test` load lib/*.ts files that import each other without extensions.
import { register } from 'node:module';

register('./resolve-ts.mjs', import.meta.url);
