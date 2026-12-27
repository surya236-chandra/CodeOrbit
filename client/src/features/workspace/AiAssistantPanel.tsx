import {
  AI_ACTIONS,
  type AiAction,
  type AiChatMessageDto,
  type AiProfileId,
  isSensitiveFilePath
} from '@codeorbit/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  KeyRound,
  Send,
  Settings2,
  ShieldAlert,
  Trash2,
  X
} from 'lucide-react';
import { type ReactElement, useEffect, useState } from 'react';
import { ApiClientError } from '../../services/apiClient';
import { deleteAiByoKey, fetchAiHealth, saveAiByoKey, sendAiChat } from '../../services/goalsAiApi';
import { Button } from '../../shared-ui/Primitives';
import { useToast } from '../../shared-ui/ToastProvider';

const BYO_PRESETS = [
  {
    label: 'Google Gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    model: 'gemini-3.5-flash-lite'
  },
  {
    label: 'Groq (Fast)',
    baseUrl: 'https://api.groq.com/openai/v1',
    model: 'openai/gpt-oss-120b'
  },
  {
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini'
  },
  {
    label: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    model: 'openai/gpt-4o-mini'
  }
] as const;

export function AiAssistantPanel({
  projectId,
  activeFile,
  onClose
}: {
  projectId: string;
  activeFile: { path: string; content: string; version: number } | null;
  onClose: () => void;
}): ReactElement {
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const [action, setAction] = useState<AiAction>('explain');
  const [prompt, setPrompt] = useState('');
  const [conversationId, setConversationId] = useState<string | undefined>(undefined);
  const [approveSensitive, setApproveSensitive] = useState(false);
  const [messages, setMessages] = useState<Array<AiChatMessageDto & { modelLabel?: string }>>([]);
  const [showSettings, setShowSettings] = useState(false);

  // Selected AI profile (e.g. Google Gemini vs Groq Llama 3.3 70B vs User Custom Key vs Ollama)
  const [selectedProfile, setSelectedProfile] = useState<AiProfileId | ''>('');
  const [byoBaseUrl, setByoBaseUrl] = useState<string>(BYO_PRESETS[0].baseUrl);
  const [byoModel, setByoModel] = useState<string>(BYO_PRESETS[0].model);
  const [byoApiKey, setByoApiKey] = useState('');

  const healthQuery = useQuery({
    queryKey: ['ai-health'],
    queryFn: fetchAiHealth,
    staleTime: 30_000
  });

  const availableModels = healthQuery.data?.availableModels ?? [];

  useEffect(() => {
    if (availableModels.length === 0) return;
    if (!selectedProfile || !availableModels.some((m) => m.id === selectedProfile)) {
      setSelectedProfile(availableModels[0]!.id);
    }
  }, [availableModels, selectedProfile]);

  const activeIsSensitive = activeFile ? isSensitiveFilePath(activeFile.path) : false;

  const saveKeyMutation = useMutation({
    mutationFn: () =>
      saveAiByoKey({
        apiKey: byoApiKey.trim(),
        baseUrl: byoBaseUrl.trim(),
        defaultModel: byoModel.trim()
      }),
    onSuccess: () => {
      setByoApiKey('');
      setSelectedProfile('user-byo');
      setShowSettings(false);
      void queryClient.invalidateQueries({ queryKey: ['ai-health'] });
      pushToast('API key encrypted (AES-256-GCM) and saved. AI is ready!', 'success');
    },
    onError: (err) => {
      pushToast(err instanceof ApiClientError ? err.message : 'Could not save API key.', 'error');
    }
  });

  const removeKeyMutation = useMutation({
    mutationFn: deleteAiByoKey,
    onSuccess: () => {
      setSelectedProfile('');
      void queryClient.invalidateQueries({ queryKey: ['ai-health'] });
      pushToast('Saved API key removed.', 'info');
    }
  });

  const chatMutation = useMutation({
    mutationFn: () =>
      sendAiChat({
        conversationId,
        projectId,
        action,
        prompt: prompt.trim(),
        ...(selectedProfile ? { profileId: selectedProfile } : {}),
        activeFile: activeFile
          ? { path: activeFile.path, content: activeFile.content, version: activeFile.version }
          : undefined,
        openFiles: [],
        approveSensitiveFiles: approveSensitive
      }),
    onSuccess: (res) => {
      setConversationId(res.conversationId);
      setMessages((prev) => [
        ...prev,
        {
          role: 'user',
          content: prompt.trim(),
          action,
          status: 'completed',
          createdAt: new Date().toISOString()
        },
        { ...res.reply, modelLabel: res.model }
      ]);
      setPrompt('');
      if (res.redactedSecretCount > 0) {
        pushToast(
          `Redacted ${res.redactedSecretCount} potential secret(s) before sending to AI.`,
          'info'
        );
      }
    },
    onError: (err) => {
      pushToast(err instanceof ApiClientError ? err.message : 'AI request failed.', 'error');
    }
  });

  const health = healthQuery.data;
  const providerReady = Boolean(health?.byoConfigured || health?.ollamaReachable);

  return (
    <aside
      aria-label="AI coding assistant"
      className="flex h-full w-full shrink-0 flex-col border-l border-[var(--co-border)] bg-[var(--co-bg-canvas)] text-sm md:w-[340px] xl:w-96"
    >
      <div className="flex items-center justify-between border-b border-[var(--co-border)] bg-[var(--co-bg-surface)] px-3.5 py-2.5 font-mono">
        <div className="flex items-center gap-2">
          <Bot className="h-5 w-5 text-[var(--co-accent)]" aria-hidden="true" />
          <span className="text-xs font-bold uppercase text-white">CodeArena AI</span>
          {health?.byoConfigured ? (
            <span className="inline-flex items-center gap-1 border border-[var(--co-accent)]/60 bg-[var(--co-accent)]/10 px-2 py-0.5 text-[10px] font-bold text-[var(--co-accent)]">
              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
              {availableModels.length > 1 ? `${availableModels.length} AIs` : 'READY'}
            </span>
          ) : health?.ollamaReachable ? (
            <span className="inline-flex items-center gap-1 border border-[var(--co-accent)]/60 bg-[var(--co-accent)]/10 px-2 py-0.5 text-[10px] font-bold text-[var(--co-accent)]">
              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
              OLLAMA
            </span>
          ) : null}
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setShowSettings((s) => !s)}
            className="inline-flex items-center gap-1 border border-transparent px-2 py-1 text-[11px] uppercase text-[var(--co-accent)] hover:border-[var(--co-border-strong)] hover:bg-[var(--co-bg-elevated)]"
          >
            <Settings2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{showSettings ? 'Chat' : 'API Key'}</span>
          </button>
          <button
            type="button"
            aria-label="Close AI assistant"
            onClick={onClose}
            className="p-1 text-slate-400 hover:bg-[var(--co-bg-elevated)] hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {health && !health.featureEnabled ? (
        <div className="flex items-start gap-2 bg-amber-950/60 p-3 text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            AI assistant is disabled on this server. Your editor, files, execution, and DSA practice
            remain 100% functional.
          </span>
        </div>
      ) : null}

      {/* BYO API Key & Provider Configuration View */}
      {showSettings ? (
        <div className="flex-1 space-y-3 overflow-y-auto p-3">
          <div className="flex items-center gap-1.5 font-semibold text-white">
            <KeyRound className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
            <span>Connect Your AI Provider</span>
          </div>
          <p className="text-slate-400">
            Paste a Gemini, Groq, OpenAI, or OpenRouter API key (stored encrypted with AES-256-GCM
            and never sent back to the browser), or run local Ollama.
          </p>

          <div className="flex flex-wrap gap-1.5">
            {BYO_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => {
                  setByoBaseUrl(preset.baseUrl);
                  setByoModel(preset.model);
                }}
                className="border border-[var(--co-border-strong)] bg-[var(--co-bg-surface)] px-2 py-1 font-mono text-[11px] text-slate-200 hover:border-[var(--co-accent)] hover:text-[var(--co-accent)]"
              >
                {preset.label}
              </button>
            ))}
          </div>

          <div className="space-y-2">
            <label className="block font-mono text-[11px] text-slate-400">
              OpenAI-Compatible Base URL
              <input
                value={byoBaseUrl}
                onChange={(e) => setByoBaseUrl(e.target.value)}
                className="mt-1 w-full border border-[var(--co-border-strong)] bg-[var(--co-bg-surface)] px-2.5 py-1.5 text-white"
              />
            </label>
            <label className="block font-mono text-[11px] text-slate-400">
              Model Name
              <input
                value={byoModel}
                onChange={(e) => setByoModel(e.target.value)}
                className="mt-1 w-full border border-[var(--co-border-strong)] bg-[var(--co-bg-surface)] px-2.5 py-1.5 text-white"
              />
            </label>
            <label className="block font-mono text-[11px] text-slate-400">
              API Key
              <input
                type="password"
                value={byoApiKey}
                onChange={(e) => setByoApiKey(e.target.value)}
                placeholder="Paste your API key..."
                className="mt-1 w-full border border-[var(--co-border-strong)] bg-[var(--co-bg-surface)] px-2.5 py-1.5 text-white"
              />
            </label>
            <Button
              variant="primary"
              className="w-full"
              disabled={!byoApiKey.trim() || saveKeyMutation.isPending}
              onClick={() => saveKeyMutation.mutate()}
            >
              {saveKeyMutation.isPending ? 'Encrypting & Saving...' : 'Save Encrypted API Key'}
            </Button>
          </div>

          {health?.byoConfigured ? (
            <div className="flex items-center justify-between border border-[var(--co-border)] bg-[var(--co-bg-surface)] p-2.5">
              <span className="text-emerald-300">Encrypted BYO key active</span>
              <Button
                variant="ghost"
                className="px-2 py-1 text-red-400"
                disabled={removeKeyMutation.isPending}
                onClick={() => removeKeyMutation.mutate()}
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Remove</span>
              </Button>
            </div>
          ) : null}
        </div>
      ) : (
        <>
          {availableModels.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5 border-b border-[var(--co-border)] bg-[var(--co-bg-surface)] px-3 py-2 font-mono">
              <span className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
                MODEL:
              </span>
              {availableModels.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedProfile(item.id)}
                  title={item.model}
                  className={`border px-2.5 py-0.5 text-[10px] font-bold uppercase transition ${
                    selectedProfile === item.id
                      ? 'border-[var(--co-accent)] bg-[var(--co-accent)] text-[var(--co-accent-contrast)]'
                      : 'border-[var(--co-border-strong)] bg-[var(--co-bg-canvas)] text-slate-300 hover:border-[var(--co-accent)]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          ) : null}

          {health?.featureEnabled && !providerReady ? (
            <div className="flex items-center justify-between gap-2 border-b border-slate-800 bg-amber-950/40 px-3 py-2 text-amber-200">
              <span>No AI provider connected yet (Ollama offline & no BYO key saved).</span>
              <Button
                variant="primary"
                className="shrink-0 px-2 py-1 text-[11px]"
                onClick={() => setShowSettings(true)}
              >
                Add API Key
              </Button>
            </div>
          ) : null}

          {/* Conversation History */}
          <div className="flex-1 space-y-3 overflow-y-auto p-3">
            {messages.length === 0 ? (
              <p className="text-slate-400">
                Ask CodeArena AI to explain, fix, optimize, write tests, or review your active file.
                Code is fenced safely as data and secrets are automatically redacted.
              </p>
            ) : (
              messages.map((m, idx) => (
                <div
                  key={idx}
                  className={`border p-3 ${
                    m.role === 'user'
                      ? 'border-[var(--co-accent)]/50 bg-[var(--co-accent)]/5 text-slate-100'
                      : 'border-[var(--co-border)] bg-[var(--co-bg-surface)] text-slate-200'
                  }`}
                >
                  <div className="mb-1 font-mono text-[10px] font-bold uppercase text-slate-400">
                    {m.role === 'user'
                      ? `You · ${m.action ?? 'chat'}`
                      : `CodeArena AI${m.modelLabel ? ` · ${m.modelLabel}` : ''}`}
                  </div>
                  {m.containsTerminalCommand ? (
                    <div className="mb-2 flex items-center gap-1 border border-amber-500/60 bg-amber-950/60 px-2 py-1 text-[11px] text-amber-200">
                      <ShieldAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>
                        Contains terminal command — review carefully before running manually.
                      </span>
                    </div>
                  ) : null}
                  <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed">
                    {m.content}
                  </pre>
                </div>
              ))
            )}
          </div>

          {/* Prompt Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (prompt.trim()) chatMutation.mutate();
            }}
            className="space-y-2 border-t border-slate-800 p-3"
          >
            <div className="flex flex-wrap gap-1 font-mono">
              {AI_ACTIONS.filter((a) => a !== 'dsa-hint').map((act) => (
                <button
                  key={act}
                  type="button"
                  onClick={() => setAction(act)}
                  className={`border px-2 py-0.5 text-[10px] font-bold uppercase ${
                    action === act
                      ? 'border-[var(--co-accent)] bg-[var(--co-accent)] text-[var(--co-accent-contrast)]'
                      : 'border-[var(--co-border-strong)] bg-[var(--co-bg-surface)] text-slate-300 hover:border-[var(--co-accent)]'
                  }`}
                >
                  {act}
                </button>
              ))}
            </div>

            {activeIsSensitive ? (
              <label className="flex items-center gap-2 border border-amber-500/60 bg-amber-950/40 p-2 text-[11px] text-amber-200">
                <input
                  type="checkbox"
                  checked={approveSensitive}
                  onChange={(e) => setApproveSensitive(e.target.checked)}
                />
                <span>Approve sharing sensitive file ({activeFile?.path}) with AI</span>
              </label>
            ) : null}

            <div className="flex gap-2">
              <input
                aria-label="Ask CodeArena AI"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder={activeFile ? `Ask about ${activeFile.path}...` : 'Ask CodeArena AI...'}
                disabled={!health?.featureEnabled || chatMutation.isPending}
                className="flex-1 border border-[var(--co-border-strong)] bg-[var(--co-bg-surface)] px-2.5 py-1.5 font-mono text-white focus:border-[var(--co-accent)] focus:outline-none"
              />
              <Button
                variant="primary"
                type="submit"
                className="px-2.5"
                disabled={!health?.featureEnabled || !prompt.trim() || chatMutation.isPending}
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            </div>
          </form>
        </>
      )}
    </aside>
  );
}
