import type {
  ExecTerminalCommandBody,
  ExtensionCatalogDto,
  ExtensionConflict,
  InstallTerminalPackagesBody,
  PushTerminalFilesBody,
  RemoveTerminalPackagesBody,
  StartDevServerBody,
  TerminalDevServerResultDto,
  TerminalExecResultDto,
  TerminalInstallPackagesResultDto,
  TerminalPortStatusDto,
  TerminalPushFilesResultDto,
  TerminalSessionDto,
  TerminalSyncResultDto
} from '@codeorbit/shared';
import { apiRequest } from './apiClient';

// --- Isolated Terminal Sessions (7.1) ---

export async function fetchTerminalSessions(): Promise<{ sessions: TerminalSessionDto[] }> {
  return apiRequest('/api/v1/terminal/sessions');
}

export async function createTerminalSession(
  projectId: string
): Promise<{ session: TerminalSessionDto }> {
  return apiRequest('/api/v1/terminal/sessions', { method: 'POST', body: { projectId } });
}

export async function openTerminalShell(
  sessionId: string,
  label = 'shell'
): Promise<{ session: TerminalSessionDto }> {
  return apiRequest(`/api/v1/terminal/sessions/${encodeURIComponent(sessionId)}/shells`, {
    method: 'POST',
    body: { label }
  });
}

export async function execTerminalCommand(
  sessionId: string,
  body: Partial<ExecTerminalCommandBody> & { command: string }
): Promise<{ result: TerminalExecResultDto }> {
  return apiRequest(`/api/v1/terminal/sessions/${encodeURIComponent(sessionId)}/exec`, {
    method: 'POST',
    body
  });
}

export async function syncTerminalWorkspace(
  sessionId: string
): Promise<{ sync: TerminalSyncResultDto }> {
  return apiRequest(`/api/v1/terminal/sessions/${encodeURIComponent(sessionId)}/sync`, {
    method: 'POST',
    body: {}
  });
}

export async function pushTerminalFiles(
  sessionId: string,
  body: PushTerminalFilesBody
): Promise<{ push: TerminalPushFilesResultDto }> {
  return apiRequest(`/api/v1/terminal/sessions/${encodeURIComponent(sessionId)}/push-files`, {
    method: 'POST',
    body
  });
}

export async function installTerminalPackages(
  sessionId: string,
  body: InstallTerminalPackagesBody
): Promise<{ install: TerminalInstallPackagesResultDto }> {
  return apiRequest(`/api/v1/terminal/sessions/${encodeURIComponent(sessionId)}/packages`, {
    method: 'POST',
    body
  });
}

export async function removeTerminalPackages(
  sessionId: string,
  body: RemoveTerminalPackagesBody
): Promise<{ remove: TerminalInstallPackagesResultDto }> {
  return apiRequest(`/api/v1/terminal/sessions/${encodeURIComponent(sessionId)}/packages`, {
    method: 'DELETE',
    body
  });
}

export async function fetchTerminalPorts(
  sessionId: string
): Promise<{ ports: TerminalPortStatusDto[] }> {
  return apiRequest(`/api/v1/terminal/sessions/${encodeURIComponent(sessionId)}/ports`);
}

export async function startTerminalDevServer(
  sessionId: string,
  body: Partial<StartDevServerBody> = {}
): Promise<{ dev: TerminalDevServerResultDto }> {
  return apiRequest(`/api/v1/terminal/sessions/${encodeURIComponent(sessionId)}/start-dev`, {
    method: 'POST',
    body
  });
}

export async function terminateTerminalSession(sessionId: string): Promise<{ terminated: true }> {
  return apiRequest(`/api/v1/terminal/sessions/${encodeURIComponent(sessionId)}`, {
    method: 'DELETE'
  });
}

// --- Declarative Extensions (7.2) ---

export async function fetchExtensionsCatalog(): Promise<{ extensions: ExtensionCatalogDto[] }> {
  return apiRequest('/api/v1/extensions');
}

export async function publishExtensionManifest(
  manifest: unknown
): Promise<{ extension: ExtensionCatalogDto }> {
  return apiRequest('/api/v1/extensions', { method: 'POST', body: manifest });
}

export async function installExtension(
  slug: string,
  priority = 10
): Promise<{ extension: ExtensionCatalogDto; conflicts: ExtensionConflict[] }> {
  return apiRequest(`/api/v1/extensions/${encodeURIComponent(slug)}/install`, {
    method: 'POST',
    body: { priority }
  });
}

export async function reconsentExtension(
  slug: string
): Promise<{ extension: ExtensionCatalogDto }> {
  return apiRequest(`/api/v1/extensions/${encodeURIComponent(slug)}/reconsent`, {
    method: 'POST',
    body: {}
  });
}

export async function uninstallExtension(slug: string): Promise<{ uninstalled: true }> {
  return apiRequest(`/api/v1/extensions/${encodeURIComponent(slug)}/install`, {
    method: 'DELETE'
  });
}
