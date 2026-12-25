import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { createSynthViteConfig } from '../ABDShared/Components/StandaloneHost/createSynthViteConfig.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig(createSynthViteConfig({
  synthRoot: __dirname,
  devPort: 5350,
  bankModelId: 'roland-mc303',
  sharedAssets: [
    'bender.png',
    'backgrounds/bg_tile512.webp',
    'models/roland-mc303.webp',
    'fx/models/roland_jv_reverb.webp',
    'fx/models/roland_jv_chorus.webp',
    'fx/models/roland_gs_delay.webp',
    'fx/models/thumbs/roland_jv_reverb.webp',
    'fx/models/thumbs/roland_jv_chorus.webp',
    'fx/models/thumbs/roland_gs_delay.webp',
  ],
  extraBanks: [{ src: '../ABDFactoryBanks/light/ABDRMC303/mc303_va_synthetic.abdbank', dest: 'mc303_va_synthetic.abdbank' }],
}));
