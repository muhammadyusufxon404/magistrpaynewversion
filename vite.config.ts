import path from 'path';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, '.', '');
    const webPort = Number(process.env.PORT || 3000);
    const botPort = Number(process.env.BOT_SERVER_PORT || 3001);
    return {
      server: {
        port: webPort,
        strictPort: true,
        host: '0.0.0.0',
        allowedHosts: true,
        proxy: {
          '/sync': `http://127.0.0.1:${botPort}`,
          '/state': `http://127.0.0.1:${botPort}`,
          '/notify-payment': `http://127.0.0.1:${botPort}`,
          '/notify-upload': `http://127.0.0.1:${botPort}`,
          '/server-time': `http://127.0.0.1:${botPort}`,
          '/health': `http://127.0.0.1:${botPort}`,
          '/debug-storage': `http://127.0.0.1:${botPort}`,
        },
      },
      preview: {
        port: webPort,
        strictPort: true,
        host: '0.0.0.0',
      },
      plugins: [react()],
      define: {
        'process.env.API_KEY': JSON.stringify(env.GEMINI_API_KEY),
        'process.env.GEMINI_API_KEY': JSON.stringify(env.GEMINI_API_KEY)
      },
      resolve: {
        alias: {
          '@': path.resolve(__dirname, '.'),
        }
      }
    };
});
