import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const react19 = (p: string) =>
  fileURLToPath(new URL(`./test-env/react19/node_modules/${p}`, import.meta.url));

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'react18',
          environment: 'jsdom',
          globals: true,
        },
      },
      {
        resolve: {
          alias: [
            { find: /^react$/, replacement: react19('react') },
            { find: /^react\/jsx-runtime$/, replacement: react19('react/jsx-runtime.js') },
            { find: /^react-dom$/, replacement: react19('react-dom') },
            { find: /^react-dom\/client$/, replacement: react19('react-dom/client.js') },
            { find: /^react-dom\/server$/, replacement: react19('react-dom/server.node.js') },
            {
              find: /^use-sync-external-store\/shim$/,
              replacement: react19('use-sync-external-store/shim/index.js'),
            },
            { find: /^@testing-library\/react$/, replacement: react19('@testing-library/react') },
          ],
        },
        test: {
          name: 'react19',
          environment: 'jsdom',
          globals: true,
        },
      },
    ],
  },
});
