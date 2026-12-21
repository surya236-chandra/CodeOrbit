export * from './sandbox/containerFlags.js';
export * from './sessions/sessionManager.js';

export const TERMINAL_SERVICE_INFO = Object.freeze({
  service: 'codeorbit-terminal-service',
  phaseTarget: 'Phase 7',
  maxShellsPerContainer: 3,
  networkPolicy: 'none'
});
