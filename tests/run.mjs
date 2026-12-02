import { build } from 'vite';
import { resolve } from 'path';

const SUITES = [
  { entry: 'tests/test-advisor-copy.ts', outFile: 'test-advisor-copy' },
  { entry: 'tests/test-copy-forbidden.ts', outFile: 'test-copy-forbidden' },
  { entry: 'tests/test-chat.ts', outFile: 'test-chat' },
  { entry: 'tests/test-auth.ts', outFile: 'test-auth' },
  { entry: 'tests/test-prediction-display.ts', outFile: 'test-prediction-display' },
];

async function main() {
  for (const suite of SUITES) {
    await build({
      build: {
        ssr: true,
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
    if (typeof mod.runAdvisorCopyTests === 'function') mod.runAdvisorCopyTests();
    if (typeof mod.runCopyForbiddenTests === 'function') mod.runCopyForbiddenTests();
    if (typeof mod.runPredictionDisplayTests === 'function') {
      mod.runPredictionDisplayTests();
    }
    if (typeof mod.runAuthTests === 'function') {
      await mod.runAuthTests();
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
