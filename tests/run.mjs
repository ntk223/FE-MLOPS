import { build } from 'vite';
import { resolve } from 'path';

const SUITES = [
  { entry: 'tests/test-person-ui.ts', outFile: 'test-person-ui' },
  { entry: 'tests/test-activity-insight.ts', outFile: 'test-activity-insight' },
  { entry: 'tests/test-reports-ui.ts', outFile: 'test-reports-ui' },
  { entry: 'tests/test-profile-drawer.ts', outFile: 'test-profile-drawer' },
  { entry: 'tests/test-feedback-ui.ts', outFile: 'test-feedback-ui' },
  { entry: 'tests/test-assignments-ui.ts', outFile: 'test-assignments-ui' },
  { entry: 'tests/test-student-workflows.ts', outFile: 'test-student-workflows' },
  { entry: 'tests/test-advisor-work.ts', outFile: 'test-advisor-work' },
  { entry: 'tests/test-gap-audit.ts', outFile: 'test-gap-audit' },
  { entry: 'tests/test-gap-fixes.ts', outFile: 'test-gap-fixes' },
  { entry: 'tests/test-support-tracking.ts', outFile: 'test-support-tracking' },
  { entry: 'tests/test-admin-statistics.ts', outFile: 'test-admin-statistics' },
  { entry: 'tests/test-class-statistics.ts', outFile: 'test-class-statistics' },
  { entry: 'tests/test-rescore.ts', outFile: 'test-rescore' },
  { entry: 'tests/test-chat.ts', outFile: 'test-chat' },
  { entry: 'tests/test-assistant-panel.ts', outFile: 'test-assistant-panel' },
  { entry: 'tests/test-auth.ts', outFile: 'test-auth' },
  { entry: 'tests/test-prediction-display.ts', outFile: 'test-prediction-display' },
  { entry: 'tests/test-demo-control.ts', outFile: 'test-demo-control' },
  { entry: 'tests/test-ai-failure.ts', outFile: 'test-ai-failure' },
  { entry: 'tests/test-real-client.ts', outFile: 'test-real-client' },
  { entry: 'tests/test-ui-regressions.ts', outFile: 'test-ui-regressions' },
  { entry: 'tests/test-queue-sorting.ts', outFile: 'test-queue-sorting' },
  { entry: 'tests/test-board.tsx', outFile: 'test-board' },
  { entry: 'tests/test-course-panels.ts', outFile: 'test-course-panels' },
  { entry: 'tests/test-trajectory.ts', outFile: 'test-trajectory' },
  { entry: 'tests/test-stream.ts', outFile: 'test-stream' },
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
    if (typeof mod.runPersonUiTests === 'function') await mod.runPersonUiTests();
    if (typeof mod.runActivityInsightTests === 'function') await mod.runActivityInsightTests();
    if (typeof mod.runReportsUiTests === 'function') await mod.runReportsUiTests();
    if (typeof mod.runProfileDrawerTests === 'function') await mod.runProfileDrawerTests();
    if (typeof mod.runFeedbackUiTests === 'function') await mod.runFeedbackUiTests();
    if (typeof mod.runAssignmentUiTests === 'function') await mod.runAssignmentUiTests();
    if (typeof mod.runStudentWorkflowTests === 'function') await mod.runStudentWorkflowTests();
    if (typeof mod.runAdvisorWorkTests === 'function') mod.runAdvisorWorkTests();
    if (typeof mod.runGapFixTests === 'function') await mod.runGapFixTests();
    if (typeof mod.runSupportTrackingTests === 'function') await mod.runSupportTrackingTests();
    if (typeof mod.runAdminStatisticsTests === 'function') await mod.runAdminStatisticsTests();
    if (typeof mod.runClassStatisticsTests === 'function') await mod.runClassStatisticsTests();
    if (typeof mod.runPredictionDisplayTests === 'function') mod.runPredictionDisplayTests();
    if (typeof mod.runAuthTests === 'function') await mod.runAuthTests();
    if (typeof mod.runChatTests === 'function') await mod.runChatTests();
    if (typeof mod.runAssistantPanelTests === 'function') await mod.runAssistantPanelTests();
    if (typeof mod.runRescoreTests === 'function') await mod.runRescoreTests();
    if (typeof mod.runQueueTests === 'function') await mod.runQueueTests();
    if (typeof mod.runAiFailureTests === 'function') await mod.runAiFailureTests();
    if (typeof mod.runBoardTests === 'function') await mod.runBoardTests();
    if (typeof mod.runCoursePanelTests === 'function') await mod.runCoursePanelTests();
    if (typeof mod.runTrajectoryTests === 'function') await mod.runTrajectoryTests();
    if (typeof mod.runStreamTests === 'function') await mod.runStreamTests();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
