import type { AiRunEvent, RuntimeMode } from '#/features/agent';
import type { ChatApi } from '#/features/conversation/api/chat';

import { ref } from 'vue';

import {
  cancelRuntimeRun,
  cancelRuntimeRunOnUnload,
  getRuntimeRunEvents,
  streamGenerationRuntimeEvents,
} from '#/features/agent';
import {
  cancelGeneration,
  cancelGenerationOnUnload,
  chatStream,
  retryGeneration as retryGenerationRequest,
  streamGeneration,
  toGenerationError,
} from '#/features/conversation/api/chat';

export interface GenerationStreamHandlers {
  onChunk?: (chunk: string) => void;
  onInputMessageId?: (messageId: string) => void;
  onAssistantMessageId?: (messageId: string) => void;
  onReasoning?: (delta: string) => void;
  onRunId?: (runId: string) => void;
  onProgress?: (message: string) => void;
  onUsage?: (usage: ChatApi.GenerationUsage) => void;
  onRuntimeEvent?: (event: AiRunEvent) => void;
  onRuntimeEvents?: (events: AiRunEvent[]) => void;
  onRuntimeReset?: () => void;
}

/**
 * The event handler shared by start() (chatStream) and retry()
 * (streamGeneration): both accept the same event shape — content,
 * reasoning delta, usage and terminal type — so one handler type covers
 * both call sites.
 */
type ChatStreamEventHandler = (
  event: ChatApi.ChatResponse & {
    payload?: string;
    type?: string;
    usage?: ChatApi.GenerationUsage;
  },
) => void;

/** The one event wiring shared by start() and retry(): reasoning + usage. */
function toChatEventHandler(
  handlers: GenerationStreamHandlers,
): ChatStreamEventHandler {
  return (event) => {
    if (event.type === 'REASONING_DELTA' && event.reasoningContent) {
      handlers.onReasoning?.(event.reasoningContent);
    } else if (event.type === 'USAGE' && event.usage) {
      handlers.onUsage?.(event.usage);
    }
  };
}

/** Owns cancellation, streaming, and runtime trace loading for the chat page. */
export function useGenerationStream() {
  const loading = ref(false);
  const activeRunId = ref<string>();
  let controller: AbortController | undefined;
  let activeMode: RuntimeMode | undefined;
  let cancelRequested = false;
  let generationFinished = false;

  async function start(
    request: ChatApi.ChatRequest,
    mode: RuntimeMode,
    handlers: GenerationStreamHandlers = {},
  ) {
    begin();
    activeMode = mode;
    try {
      const generationId = await chatStream(
        request,
        handlers.onChunk ?? (() => {}),
        {
          signal: controller?.signal,
          onInputMessageId: handlers.onInputMessageId,
          onAssistantMessageId: handlers.onAssistantMessageId,
          onEvent: toChatEventHandler(handlers),
          onProgress: handlers.onProgress,
          onRunId: (runId) => {
            activeRunId.value = runId;
            handlers.onRunId?.(runId);
          },
        },
      );
      activeRunId.value ??= generationId;
      generationFinished = true;
      await loadTrace(mode, generationId, handlers);
    } catch (error) {
      // Normalise so callers can tell a server terminal failure (FAILED /
      // 429, carrying status/errorCode) from a local transport error; a
      // user cancellation still surfaces as AbortError.
      if (error instanceof DOMException && error.name === 'AbortError')
        throw error;
      throw toGenerationError(error);
    } finally {
      finish();
    }
  }

  async function retry(
    messageId: string,
    request: { model?: string; platform?: string },
    handlers: GenerationStreamHandlers = {},
    mode: RuntimeMode = 'chat',
  ) {
    begin();
    activeMode = mode;
    try {
      const run = await retryGenerationRequest(messageId, request, {
        signal: controller?.signal,
      });
      activeRunId.value = run.id;
      handlers.onRunId?.(run.id);
      if (run.assistantMessageId)
        handlers.onAssistantMessageId?.(run.assistantMessageId);
      await streamGeneration(
        run.id,
        handlers.onChunk ?? (() => {}),
        controller?.signal,
        toChatEventHandler(handlers),
      );
      generationFinished = true;
      await loadTrace(mode, run.id, handlers);
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError')
        throw error;
      throw toGenerationError(error);
    } finally {
      finish();
    }
  }

  /** Trace loading is observational: it must not turn a completed chat into an error. */
  async function loadTrace(
    mode: RuntimeMode,
    generationId: string,
    handlers: GenerationStreamHandlers,
  ) {
    handlers.onRuntimeReset?.();
    try {
      if (mode === 'agent') {
        handlers.onRuntimeEvents?.(
          (await getRuntimeRunEvents(generationId)) ?? [],
        );
      } else {
        await streamGenerationRuntimeEvents(
          generationId,
          handlers.onRuntimeEvent ?? (() => {}),
          controller?.signal,
        );
      }
    } catch {
      // Runtime tracing is observational and must not turn a completed chat into an error.
    }
  }

  async function stop(mode: RuntimeMode) {
    const runId = activeRunId.value;
    cancelRequested = true;
    controller?.abort();
    if (runId) {
      try {
        if (mode === 'agent') await cancelRuntimeRun(runId);
        else await cancelGeneration(runId);
      } catch {
        // Local abort still releases the UI when cancellation persistence fails.
      }
    }
  }

  function dispose(unloading = false) {
    const runId = activeRunId.value;
    if (loading.value && !generationFinished && !cancelRequested && runId) {
      cancelRequested = true;
      if (activeMode === 'agent') {
        const cancellation = unloading
          ? cancelRuntimeRunOnUnload(runId)
          : cancelRuntimeRun(runId);
        void cancellation.catch(() => {});
      } else {
        // Chat (and rag) generations run on the same cancel endpoint: stop
        // the backend run too, not just the local fetch. While the page is
        // closing the request goes out with keepalive, as for agent runs.
        const cancellation = unloading
          ? cancelGenerationOnUnload(runId)
          : cancelGeneration(runId);
        void cancellation.catch(() => {});
      }
    }
    controller?.abort();
  }

  function begin() {
    if (loading.value) throw new Error('generation already in progress');
    loading.value = true;
    controller = new AbortController();
    activeRunId.value = undefined;
    activeMode = undefined;
    cancelRequested = false;
    generationFinished = false;
  }

  function finish() {
    loading.value = false;
    controller = undefined;
    activeRunId.value = undefined;
    activeMode = undefined;
  }

  return { activeRunId, dispose, loading, retry, start, stop };
}
