import { build } from 'vite';
import { resolve } from 'path';

const SUITES = [
  { entry: 'tests/test-support-tracking.ts', outFile: 'test-support-tracking' },
  { entry: 'tests/test-admin-statistics.ts', outFile: 'test-admin-statistics' },
  { entry: 'tests/test-class-statistics.ts', outFile: 'test-class-statistics' },
  { entry: 'tests/test-demo-control.ts', outFile: 'test-demo-control' },
  { entry: 'tests/test-rescore.ts', outFile: 'test-rescore' },
  { entry: 'tests/test-chat.ts', outFile: 'test-chat' },
  { entry: 'tests/test-auth.ts', outFile: 'test-auth' },
  { entry: 'tests/test-prediction-display.ts', outFile: 'test-prediction-display' },
  { entry: 'tests/test-ai-failure.ts', outFile: 'test-ai-failure' },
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
    if (typeof mod.runSupportTrackingTests === 'function') await mod.runSupportTrackingTests();
    if (typeof mod.runAdminStatisticsTests === 'function') await mod.runAdminStatisticsTests();
    if (typeof mod.runClassStatisticsTests === 'function') await mod.runClassStatisticsTests();
    if (typeof mod.runPredictionDisplayTests === 'function') mod.runPredictionDisplayTests();
    if (typeof mod.runAuthTests === 'function') await mod.runAuthTests();
    if (typeof mod.runChatTests === 'function') await mod.runChatTests();
    if (typeof mod.runRescoreTests === 'function') await mod.runRescoreTests();
    if (typeof mod.runQueueTests === 'function') await mod.runQueueTests();
    if (typeof mod.runAiFailureTests === 'function') await mod.runAiFailureTests();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
