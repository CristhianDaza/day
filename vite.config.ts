import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
export default defineConfig({
  plugins: [vue()],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'firestore', test: /@firebase[\\/]firestore/ },
            { name: 'auth', test: /@firebase[\\/]auth/ },
          ],
        },
      },
    },
  },
});
