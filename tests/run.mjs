import { build } from 'vite';
import { resolve } from 'path';

const SUITES = [
  { entry: 'tests/test-chat.ts', outFile: 'test-chat' },
  { entry: 'tests/test-auth.ts', outFile: 'test-auth' },
  { entry: 'tests/test-real-client.ts', outFile: 'test-real-client' },
  { entry: 'tests/test-ui-regressions.ts', outFile: 'test-ui-regressions' },
  { entry: 'tests/test-queue-sorting.ts', outFile: 'test-queue-sorting' },
];

async function main() {
  for (const suite of SUITES) {
    await build({
      build: {
        ssr: true,
        target: 'esnext',
        lib: {
          entry: resolve(process.cwd(), suite.entry),
          formats: ['es'],
          fileName: () => `${suite.outFile}.js`,
        },
        emptyOutDir: false,
        outDir: resolve(process.cwd(), 'tests/dist'),
      },
    });

    const mod = await import(`./dist/${suite.outFile}.js`);
    if (typeof mod.runAuthTests === 'function') await mod.runAuthTests();
    if (typeof mod.runChatTests === 'function') await mod.runChatTests();
    if (typeof mod.runQueueTests === 'function') await mod.runQueueTests();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
