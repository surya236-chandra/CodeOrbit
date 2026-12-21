import type { FileRecord } from '@codeorbit/shared';
import { configureStore, createSlice, type PayloadAction } from '@reduxjs/toolkit';

export const MAX_OPEN_TABS = 20; // EC-083 tab cap to prevent Monaco model leaks

export type SaveStatus = 'saved' | 'dirty' | 'saving' | 'offline' | 'conflict' | 'error';

export interface ConflictRecord {
  fileId: string;
  localContent: string;
  serverFile: FileRecord;
}

export interface UiState {
  sidebarCollapsed: boolean;
  cookiesBlockedWarning: boolean;
}

export interface WorkspaceUiState {
  activeProjectId: string | null;
  openTabIds: string[];
  activeTabId: string | null;
  splitTabId: string | null;
  dirtyByFileId: Record<string, string>;
  saveStatusByFileId: Record<string, SaveStatus>;
  conflict: ConflictRecord | null;
  commandPaletteOpen: boolean;
  explorerWidth: number;
  tabCapWarning: boolean;
}

const uiSlice = createSlice({
  name: 'ui',
  initialState: {
    sidebarCollapsed: false,
    cookiesBlockedWarning: false
  } as UiState,
  reducers: {
    toggleSidebar(state) {
      state.sidebarCollapsed = !state.sidebarCollapsed;
    },
    setCookiesBlockedWarning(state, action: PayloadAction<boolean>) {
      state.cookiesBlockedWarning = action.payload;
    }
  }
});

/**
 * Redux Toolkit owns ONLY IDE/UI-local state (PROJECT_PLAN.md §8).
 * Server entities (projects, file metadata, revisions) live exclusively in TanStack Query.
 */
const workspaceSlice = createSlice({
  name: 'workspace',
  initialState: {
    activeProjectId: null,
    openTabIds: [],
    activeTabId: null,
    splitTabId: null,
    dirtyByFileId: {},
    saveStatusByFileId: {},
    conflict: null,
    commandPaletteOpen: false,
    explorerWidth: 260,
    tabCapWarning: false
  } as WorkspaceUiState,
  reducers: {
    initWorkspaceProject(
      state,
      action: PayloadAction<{
        projectId: string;
        restoredTabs: string[];
        activeTabId: string | null;
      }>
    ) {
      state.activeProjectId = action.payload.projectId;
      state.openTabIds = action.payload.restoredTabs.slice(0, MAX_OPEN_TABS);
      state.activeTabId = action.payload.activeTabId ?? state.openTabIds[0] ?? null;
      state.splitTabId = null;
      state.dirtyByFileId = {};
      state.saveStatusByFileId = {};
      state.conflict = null;
      state.tabCapWarning = false;
    },
    openTab(state, action: PayloadAction<string>) {
      const fileId = action.payload;
      state.tabCapWarning = false;
      if (!state.openTabIds.includes(fileId)) {
        if (state.openTabIds.length >= MAX_OPEN_TABS) {
          state.tabCapWarning = true;
          return;
        }
        state.openTabIds.push(fileId);
      }
      state.activeTabId = fileId;
    },
    closeTab(state, action: PayloadAction<string>) {
      const fileId = action.payload;
      state.openTabIds = state.openTabIds.filter((id) => id !== fileId);
      delete state.dirtyByFileId[fileId];
      delete state.saveStatusByFileId[fileId];
      if (state.activeTabId === fileId) {
        state.activeTabId = state.openTabIds[state.openTabIds.length - 1] ?? null;
      }
      if (state.splitTabId === fileId) {
        state.splitTabId = null;
      }
      state.tabCapWarning = false;
    },
    setActiveTab(state, action: PayloadAction<string | null>) {
      state.activeTabId = action.payload;
    },
    setSplitTab(state, action: PayloadAction<string | null>) {
      state.splitTabId = action.payload;
    },
    setDirtyContent(state, action: PayloadAction<{ fileId: string; content: string }>) {
      state.dirtyByFileId[action.payload.fileId] = action.payload.content;
      state.saveStatusByFileId[action.payload.fileId] = 'dirty';
    },
    clearDirtyContent(state, action: PayloadAction<string>) {
      delete state.dirtyByFileId[action.payload];
      state.saveStatusByFileId[action.payload] = 'saved';
    },
    setSaveStatus(state, action: PayloadAction<{ fileId: string; status: SaveStatus }>) {
      state.saveStatusByFileId[action.payload.fileId] = action.payload.status;
    },
    setConflict(state, action: PayloadAction<ConflictRecord | null>) {
      state.conflict = action.payload;
      if (action.payload) {
        state.saveStatusByFileId[action.payload.fileId] = 'conflict';
      }
    },
    setCommandPaletteOpen(state, action: PayloadAction<boolean>) {
      state.commandPaletteOpen = action.payload;
    },
    setExplorerWidth(state, action: PayloadAction<number>) {
      state.explorerWidth = action.payload;
    }
  }
});

export const { toggleSidebar, setCookiesBlockedWarning } = uiSlice.actions;
export const {
  initWorkspaceProject,
  openTab,
  closeTab,
  setActiveTab,
  setSplitTab,
  setDirtyContent,
  clearDirtyContent,
  setSaveStatus,
  setConflict,
  setCommandPaletteOpen,
  setExplorerWidth
} = workspaceSlice.actions;

export const store = configureStore({
  reducer: {
    ui: uiSlice.reducer,
    workspace: workspaceSlice.reducer
  }
});

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;
