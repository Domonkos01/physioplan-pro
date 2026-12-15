import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [
    react(), tailwindcss(),
    {
      name: 'local-dev-react-refresh',
      apply: 'serve',
      // Vite's inline React Refresh preamble is development-only; preview serves the strict build.
      transformIndexHtml: html => html.replace(/^\s*<meta http-equiv="Content-Security-Policy"[^>]+>\r?$/m, ''),
    },
  ],
  base: '/physioplan-pro/',
  build: {
    rollupOptions: {
      onwarn(warning, defaultHandler) {
        // Zod's prose mentions @__PURE__; these two comments are not optimizer annotations.
        if (warning.code === 'INVALID_ANNOTATION'
          && /[\\/]node_modules[\\/]zod[\\/]v4[\\/]core[\\/](util|regexes)\.js$/.test(warning.id ?? '')
          && /Wrapped in a|Anchors a pattern source/.test(warning.message)) return;
        defaultHandler(warning);
      },
      output: {
        manualChunks(id) {
          if (/[\\/]node_modules[\\/]@supabase[\\/]/.test(id)) return 'vendor-supabase';
          if (/[\\/]node_modules[\\/]zod[\\/]/.test(id)) return 'vendor-zod';
        },
      },
    },
  },
});
