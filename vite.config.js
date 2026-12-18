import { defineConfig } from 'vite';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createSharedBanksPlugin } from '../ABDShared/Assets/banks/serveSharedBanksPlugin.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const sharedRoot = path.resolve(__dirname, '..', 'ABDShared');
const sharedAssetsRoot = path.resolve(sharedRoot, 'Assets');
const sharedAssetsDir = path.resolve(sharedAssetsRoot, 'assets');
const bankManagerWorkspaceRoot = path.resolve(__dirname, '..', 'ABDBankManager', 'packages', 'workspace', 'src');

export default defineConfig({
  root: path.resolve(__dirname, 'WebUI'),
  base: './',
  resolve: {
    alias: {
      '@abdsynths/bank-manager-workspace': path.join(bankManagerWorkspaceRoot, 'index.js'),
    },
  },
  plugins: [
    {
      name: 'serve-and-copy-mc303-assets',
      configureServer(server) {
        const isInside = (fp, rootDir) => fp === rootDir || fp.startsWith(rootDir + path.sep);
        server.middlewares.use('/wasm', (req, res, next) => {
          const wasmRoot = path.resolve(__dirname, 'WebUI', 'src', 'wasm');
          const rel = decodeURIComponent((req.url || '/').split('?')[0]).replace(/^\/+/, '');
          const fp = path.resolve(wasmRoot, rel);
          if (isInside(fp, wasmRoot) && fs.existsSync(fp) && fs.statSync(fp).isFile()) {
            res.setHeader('Content-Type', fp.endsWith('.wasm') ? 'application/wasm' : 'application/javascript; charset=utf-8');
            fs.createReadStream(fp).pipe(res);
            return;
          }
          next();
        });
        server.middlewares.use('/assets', (req, res, next) => {
          const rel = decodeURIComponent((req.url || '/').split('?')[0]).replace(/^\/+/, '');
          const pA = path.resolve(sharedAssetsDir, rel);
          const pB = path.resolve(sharedAssetsRoot, rel);
          const candidate = isInside(pA, sharedAssetsDir) && fs.existsSync(pA) && fs.statSync(pA).isFile()
            ? pA
            : (isInside(pB, sharedAssetsRoot) && fs.existsSync(pB) && fs.statSync(pB).isFile() ? pB : '');
          if (candidate) {
            const ext = path.extname(candidate).toLowerCase();
            res.setHeader('Content-Type', ext === '.webp' ? 'image/webp' : ext === '.png' ? 'image/png' : ext === '.svg' ? 'image/svg+xml' : 'application/octet-stream');
            fs.createReadStream(candidate).pipe(res);
            return;
          }
          next();
        });
      },
      closeBundle() {
        const distAssets = path.resolve(__dirname, 'WebUI', 'dist', 'assets');
        for (const rel of [
          path.join('models', 'roland-mc303.webp'),
          path.join('fx', 'models', 'roland_jv_reverb.webp'),
          path.join('fx', 'models', 'roland_jv_chorus.webp'),
          path.join('fx', 'models', 'roland_gs_delay.webp'),
          path.join('fx', 'models', 'thumbs', 'roland_jv_reverb.webp'),
          path.join('fx', 'models', 'thumbs', 'roland_jv_chorus.webp'),
          path.join('fx', 'models', 'thumbs', 'roland_gs_delay.webp'),
          path.join('backgrounds', 'bg_tile512.webp'),
          'bender.png',
        ]) {
          const pA = path.join(sharedAssetsDir, rel);
          const src = fs.existsSync(pA) ? pA : path.join(sharedAssetsRoot, rel);
          const dst = path.join(distAssets, rel);
          if (fs.existsSync(src)) {
            fs.mkdirSync(path.dirname(dst), { recursive: true });
            fs.copyFileSync(src, dst);
          }
        }
        const iconsDir = path.resolve(__dirname, 'Assets', 'icons');
        for (const iconName of ['abdrmc303_32.png', 'abdrmc303_192.png', 'abdrmc303_256.png', 'abdrmc303_512.png']) {
          const src = path.join(iconsDir, iconName);
          const dst = path.join(distAssets, iconName);
          if (fs.existsSync(src)) {
            fs.mkdirSync(path.dirname(dst), { recursive: true });
            fs.copyFileSync(src, dst);
          }
        }
        const srcWasm = path.resolve(__dirname, 'WebUI', 'src', 'wasm');
        const dstWasm = path.resolve(__dirname, 'WebUI', 'dist', 'wasm');
        if (fs.existsSync(srcWasm)) {
          fs.mkdirSync(dstWasm, { recursive: true });
          for (const entry of fs.readdirSync(srcWasm)) {
            const fp = path.join(srcWasm, entry);
            if (fs.statSync(fp).isFile()) fs.copyFileSync(fp, path.join(dstWasm, entry));
          }
        }
      },
    },
    createSharedBanksPlugin('roland-mc303', path.resolve(__dirname, 'WebUI', 'dist')),
  ],
  server: {
    port: 5350,
    strictPort: true,
    fs: { allow: ['..', sharedRoot] },
  },
  build: {
    outDir: path.resolve(__dirname, 'WebUI', 'dist'),
    emptyOutDir: true,
    assetsInlineLimit: 0,
  },
});
