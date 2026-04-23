
import path from 'path';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, '.', '');
    return {
      server: {
        port: 3000,
        host: '0.0.0.0',
      },
      plugins: [react()],
      define: {
        // --- CẤU HÌNH MẬT KHẨU ADMIN TẠI ĐÂY ---
        // Đã cập nhật theo yêu cầu
        'process.env.ADMIN_PASSWORD': JSON.stringify(env.ADMIN_PASSWORD || 'Ban@Long@123') 
      },
      resolve: {
        alias: {
          '@': path.resolve(__dirname, '.'),
        }
      }
    };
});
