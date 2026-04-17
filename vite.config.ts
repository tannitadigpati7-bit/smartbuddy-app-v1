import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig, loadEnv} from 'vite';

export default defineConfig(({mode}) => {
  const env = loadEnv(mode, '.', '');
  console.log(`[Vite] GEMINI_API_KEY found in .env.local: ${env.VITE_GEMINI_API_KEY ? '✅ YES' : '❌ NO'}`);
  return {
    plugins: [react(), tailwindcss()],
    envDir: '.',
    define: {
      'process.env.GEMINI_API_KEY': JSON.stringify(env.VITE_GEMINI_API_KEY || env.GEMINI_API_KEY),
    },
    // LOGGING TO TERMINAL
    build: {
      rollupOptions: {
        onLog(level, log, next) {
          if (log.message.includes('API_KEY')) console.log(`[Vite Build] Env check: ${env.VITE_GEMINI_API_KEY ? 'FOUND' : 'MISSING'}`);
          next(level, log);
        }
      }
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modifyâfile watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
    },
  };
});
