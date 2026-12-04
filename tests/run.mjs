import { build } from 'vite';
import { resolve } from 'path';

async function main() {
  for (const name of ['test-chat', 'test-real-client']) {
    await build({
      build: {
        ssr: true,
        lib: { entry: resolve(process.cwd(), `tests/${name}.ts`), formats: ['es'] },
        target: 'esnext', emptyOutDir: false,
        outDir: resolve(process.cwd(), 'tests/dist'),
      },
    });
    await import(`./dist/${name}.js`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
