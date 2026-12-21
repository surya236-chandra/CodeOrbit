import { describe, expect, it } from 'vitest';
import {
  clampExplorerWidth,
  deleteOfflineEdit,
  listOfflineEditsForProject,
  putOfflineEdit,
  safeStorageGet,
  safeStorageSet
} from '../offlineBuffer';

describe('Offline Buffer, Storage Fallback & Viewport Clamping (Phase 2)', () => {
  it('EC-001 buffers unsaved edits ordered by timestamp and clears on flush', async () => {
    await putOfflineEdit({
      fileId: 'f2',
      projectId: 'p1',
      content: 'second',
      baseVersion: 2,
      updatedAt: 200
    });
    await putOfflineEdit({
      fileId: 'f1',
      projectId: 'p1',
      content: 'first',
      baseVersion: 1,
      updatedAt: 100
    });

    const list = await listOfflineEditsForProject('p1');
    expect(list.map((e) => e.fileId)).toEqual(['f1', 'f2']);

    await deleteOfflineEdit('f1');
    await deleteOfflineEdit('f2');
    expect(await listOfflineEditsForProject('p1')).toEqual([]);
  });

  it('EC-089 localStorage wrapper falls back cleanly to memory when window.localStorage is unavailable', () => {
    safeStorageSet('codeorbit:testKey', 'ok');
    expect(safeStorageGet('codeorbit:testKey')).toBe('ok');
  });

  it('EC-090 explorer panel width from wide screen clamps safely to smaller viewports', () => {
    expect(clampExplorerWidth(900, 800)).toBe(320);
    expect(clampExplorerWidth(50, 1440)).toBe(180);
    expect(clampExplorerWidth(260, 1440)).toBe(260);
  });
});
