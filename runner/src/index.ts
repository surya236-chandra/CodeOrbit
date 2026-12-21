import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createRunnerApp } from './api/app.js';
import { DockerSandboxExecutor } from './sandbox/executor.js';

export { createRunnerApp } from './api/app.js';
export {
  LANGUAGE_SPECS,
  LANGUAGE_SPEC_LIST,
  detectJavaMainClass,
  toPosixWorkspacePath
} from './languages/specs.js';
export { buildHardenedDockerArgs, getContainerName } from './sandbox/dockerFlags.js';
export { DockerSandboxExecutor, type SandboxExecutor } from './sandbox/executor.js';

const currentFile = fileURLToPath(import.meta.url);
const isMain =
  process.argv[1] !== undefined &&
  path.resolve(currentFile).toLowerCase() === path.resolve(process.argv[1]).toLowerCase();

if (isMain) {
  const token = process.env.RUNNER_SERVICE_TOKEN ?? '';
  if (token.length < 32) {
    console.error('RUNNER_SERVICE_TOKEN (>= 32 chars) is required to boot @codeorbit/runner');
    process.exit(1);
  }
  const port = Number(process.env.RUNNER_PORT ?? '4100');
  const executor = new DockerSandboxExecutor();

  // EC-158: Reconcile any orphaned containers left over from a prior crash on startup
  void executor.reapOrphanContainers(new Set()).then((reaped) => {
    if (reaped.length > 0) {
      console.warn(`Reaped ${reaped.length} orphan execution container(s) on startup`);
    }
  });

  const app = createRunnerApp({ serviceToken: token, executor });
  app.listen(port, () => {
    console.warn(`CodeOrbit Runner service listening on port ${port}`);
  });
}
