import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { createSynthVitestConfig } from '../ABDShared/Components/StandaloneHost/createSynthVitestConfig.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig(createSynthVitestConfig({ synthRoot: __dirname }));
