import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import { sites } from './build/sites-vite-plugin.js';
import { clientMembers } from './build/client-members.js';

const hostingConfig = JSON.parse(readFileSync(new URL('./.openai/hosting.json', import.meta.url), 'utf8'));
const PLACEHOLDER_DATABASE_ID = '00000000-0000-4000-8000-000000000000';

export default defineConfig(async () => {
  process.env.WRANGLER_WRITE_LOGS ??= 'false';
  process.env.WRANGLER_LOG_PATH ??= '.wrangler/logs';
  process.env.MINIFLARE_REGISTRY_PATH ??= '.wrangler/registry';
  const { cloudflare } = await import('@cloudflare/vite-plugin');

  return {
    environments: {
      client: {
        build: {
          modulePreload: { polyfill: false },
          rolldownOptions: {
            treeshake: { manualPureFunctions: ['Object.freeze'] },
            output: { minify: { mangleProps: { include: clientMembers } } }
          }
        }
      }
    },
    build: {
      rolldownOptions: {
        output: {
          comments: false,
          minify: {
            compress: { dropConsole: true, maxIterations: 100 }
          }
        }
      }
    },
    plugins: [
      sites(),
      cloudflare({
        config: {
          name: 'server',
          main: './worker/index.js',
          compatibility_date: '2026-05-15',
          assets: {
            binding: 'ASSETS',
            not_found_handling: 'single-page-application'
          },
          d1_databases: hostingConfig.d1
            ? [{
                binding: hostingConfig.d1,
                database_name: 'prism-era-leaderboard',
                migrations_dir: 'drizzle',
                database_id: PLACEHOLDER_DATABASE_ID
              }]
            : []
        }
      })
    ]
  };
});
