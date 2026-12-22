import { useAccessStore } from '@vben/stores';

import { requestClient } from '#/shared/api/request';
import { consumeEventStream } from '#/shared/api/stream';

export namespace ChatApi {
  export interface ChatRequest {
    model?: string;
    platform?: string;
    prompt: string;
    conversationId?: string;
    sceneType?: string;
    appId?: string;
    appVersionId?: string;
    sourceMessageId?: string;
  }

  export interface ChatResponse {
    content: string;
    success: boolean;
    type?: string;
    reasoningContent?: string;
    payload?: string;
    errorMessage?: string;
  }
  export interface GenerationEvent {
    createdAt: string;
    generationRunId: string;
    payload: string;
    sequence: number;
    type: string;
  }
  export interface Conversation {
    id: string;
    model?: string;
    platform?: string;
    title?: string;
    sceneType?: string;
    status?: string;
    activeLeafMessageId?: string;
  }
  export interface ConversationMessage {
    id: string;
    role: 'ASSISTANT' | 'SYSTEM' | 'TOOL' | 'USER';
    contentParts?: Array<{ text?: string; type: string }>;
    toolCall?: Record<string, unknown>;
  }
  export interface GenerationUsage {
    promptTokens?: number;
    completionTokens?: number;
    totalTokens?: number;
    estimated?: boolean;
  }
  export interface PromptPreview {
    messages: ConversationMessage[];
    sources?: Array<{
      content: string;
      estimatedTokens: number;
      source: string;
    }>;
    estimatedTokens: number;
    modelParameters?: Record<string, unknown>;
    promptHash?: string;
  }

  export interface OptionItem {
    code?: string;
    id: number;
    isDefault?: string;
    name: string;
    value?: string;
  }
}

/**
 * A generation failure that keeps the server's status, error code and
 * Retry-After value instead of collapsing everything into a plain message.
 * The backend reports quota admission denials as HTTP 429 whose reason is the
 * error code (e.g. `QUOTA_EXCEEDED`); it does not currently send a
 * `Retry-After` header, but one is honoured when present.
 */
export class GenerationError extends Error {
  readonly errorCode?: string;
  readonly retryAfterSeconds?: number;
  readonly status?: number;

  constructor(
    message: string,
    options: {
      errorCode?: string;
      retryAfterSeconds?: number;
      status?: number;
    } = {},
  ) {
    super(message);
    this.name = 'GenerationError';
    this.errorCode = options.errorCode;
    this.retryAfterSeconds = options.retryAfterSeconds;
    this.status = options.status;
  }

  get quotaExceeded() {
    return this.status === 429;
  }
}

function parseRetryAfter(value: string | null | undefined): number | undefined {
  if (!value) return undefined;
  const seconds = Number.parseInt(value, 10);
  if (Number.isFinite(seconds) && seconds >= 0) return seconds;
  const until = Date.parse(value);
  if (Number.isFinite(until)) {
    return Math.max(0, Math.ceil((until - Date.now()) / 1000));
  }
  return undefined;
}

/** Normalises a request-client (axios-style) failure into a GenerationError. */
export function toGenerationError(error: unknown): GenerationError {
  if (error instanceof GenerationError) return error;
  if (error instanceof DOMException) {
    return new GenerationError(error.message || 'Generation aborted');
  }
  const response = (
    error as {
      response?: {
        data?: Record<string, unknown>;
        headers?: Record<string, string>;
        status?: number;
      };
    } | null
  )?.response;
  if (!response) {
    return new GenerationError(
      error instanceof Error ? error.message : 'Generation failed',
    );
  }
  const data = response.data ?? {};
  const message =
    (typeof data.message === 'string' && data.message) ||
    (typeof data.error === 'string' && data.error) ||
    (error instanceof Error ? error.message : '') ||
    `Request failed: ${response.status ?? 'unknown'}`;
  const errorCode =
    (typeof data.code === 'string' && data.code) ||
    (typeof data.errorCode === 'string' && data.errorCode) ||
    (response.status === 429 && typeof data.message === 'string'
      ? data.message
      : undefined);
  return new GenerationError(message, {
    errorCode,
    retryAfterSeconds: parseRetryAfter(response.headers?.['retry-after']),
    status: response.status,
  });
}

/** User-facing copy for a generation failure; 429 gets quota copy + retry time. */
export function formatGenerationError(error: unknown): string {
  const failure = toGenerationError(error);
  if (failure.quotaExceeded) {
    const retry =
      failure.retryAfterSeconds === undefined
        ? '请稍后再试'
        : failure.retryAfterSeconds <= 0
          ? '可立即重试'
          : `约 ${failure.retryAfterSeconds} 秒后可重试`;
    const code = failure.errorCode ? `（${failure.errorCode}）` : '';
    return `配额已用完或请求过于频繁，${retry}${code}`;
  }
  return failure.message || 'Generation failed';
}

/** Throws a GenerationError carrying the status/body of a failed SSE response. */
async function assertStreamResponseOk(response: Response): Promise<void> {
  if (response.ok) return;
  let message = `Stream error: ${response.status}`;
  let errorCode: string | undefined;
  try {
    const text = await response.text();
    if (text) {
      try {
        const body = JSON.parse(text) as Record<string, unknown>;
        if (typeof body.message === 'string' && body.message)
          message = body.message;
        else if (typeof body.error === 'string' && body.error)
          message = body.error;
        if (typeof body.code === 'string') errorCode = body.code;
        else if (typeof body.errorCode === 'string')
          errorCode = body.errorCode;
      } catch {
        message = text.slice(0, 200) || message;
      }
    }
  } catch {
    // Keep the status-only message when the error body is unreadable.
  }
  throw new GenerationError(message, {
    errorCode,
    retryAfterSeconds: parseRetryAfter(
      response.headers.get('retry-after'),
    ),
    status: response.status,
  });
}

function parseUsagePayload(
  payload: string,
): ChatApi.GenerationUsage | undefined {
  try {
    const parsed = JSON.parse(payload) as Record<string, unknown>;
    const usage: ChatApi.GenerationUsage = {
      promptTokens:
        typeof parsed.promptTokens === 'number'
          ? parsed.promptTokens
          : undefined,
      completionTokens:
        typeof parsed.completionTokens === 'number'
          ? parsed.completionTokens
          : undefined,
      totalTokens:
        typeof parsed.totalTokens === 'number'
          ? parsed.totalTokens
          : undefined,
      estimated:
        typeof parsed.estimated === 'boolean' ? parsed.estimated : undefined,
    };
    if (
      usage.promptTokens === undefined &&
      usage.completionTokens === undefined &&
      usage.totalTokens === undefined
    ) {
      return undefined;
    }
    usage.totalTokens ??=
      usage.promptTokens !== undefined &&
      usage.completionTokens !== undefined
        ? usage.promptTokens + usage.completionTokens
        : undefined;
    return usage;
  } catch {
    return undefined;
  }
}

async function getModelOptions(platformId?: number) {
  return requestClient.get<ChatApi.OptionItem[]>(
    '/api/model/model-configurations/options',
    { params: platformId ? { platformId } : {} },
  );
}

async function listConversations(offset = 0, limit = 50) {
  return requestClient.get<ChatApi.Conversation[]>(
    '/api/conversation/conversations',
    { params: { limit, offset } },
  );
}

async function createConversation(
  data: {
    model?: string;
    platform?: string;
    sceneType?: string;
    systemPrompt?: string;
    title?: string;
  },
  options: { idempotencyKey?: string } = {},
) {
  // Callers retrying one logical creation must pass the same key so the
  // backend replays the already-created conversation instead of creating a
  // same-titled duplicate; a fresh key is only for a new logical creation.
  return requestClient.post<ChatApi.Conversation>(
    '/api/conversation/conversations',
    { ...data, sceneType: data.sceneType ?? 'chat' },
    {
      headers: {
        'Idempotency-Key': options.idempotencyKey ?? crypto.randomUUID(),
      },
    },
  );
}

async function getConversationMessages(id: string) {
  return requestClient.get<ChatApi.ConversationMessage[]>(
    `/api/conversation/conversations/${id}/messages`,
  );
}

async function getPromptPreview(id: string) {
  return requestClient.get<ChatApi.PromptPreview>(
    `/api/conversation/conversations/${id}/prompt-preview`,
  );
}

async function cancelGeneration(id: string) {
  return requestClient.post(`/api/conversation/generations/${id}/cancel`);
}

/** Lets the chat cancellation request finish while the page is closing. */
export function cancelGenerationOnUnload(id: string) {
  const token = useAccessStore().accessToken;
  const baseURL = requestClient.getBaseUrl() ?? '';
  return fetch(
    `${baseURL}/api/conversation/generations/${encodeURIComponent(id)}/cancel`,
    {
      method: 'POST',
      headers: { Authorization: token ? `Bearer ${token}` : '' },
      keepalive: true,
    },
  );
}

async function editMessage(messageId: string, content: string) {
  return requestClient.post<ChatApi.ConversationMessage>(
    `/api/conversation/messages/${messageId}/edits`,
    { content },
    { headers: { 'Idempotency-Key': crypto.randomUUID() } },
  );
}

async function retryGeneration(
  messageId: string,
  data: { model?: string; platform?: string },
  options: { signal?: AbortSignal } = {},
) {
  const requestOptions = {
    headers: { 'Idempotency-Key': crypto.randomUUID() },
    ...(options.signal ? { signal: options.signal } : {}),
  };
  return requestClient.post<{ assistantMessageId?: string; id: string }>(
    `/api/conversation/messages/${messageId}/generations`,
    data,
    requestOptions,
  );
}

async function listBranches(conversationId: string) {
  return requestClient.get<ChatApi.Conversation[]>(
    `/api/conversation/conversations/${conversationId}/branches`,
  );
}

async function setActiveLeaf(conversationId: string, messageId: string) {
  return requestClient.post(
    `/api/conversation/conversations/${conversationId}/active-leaf`,
    { messageId },
  );
}

async function chat(
  data: ChatApi.ChatRequest,
  options: {
    onAssistantMessageId?: (messageId: string) => void;
    onEvent?: (
      event: ChatApi.ChatResponse & { payload?: string; type?: string },
    ) => void;
    onInputMessageId?: (messageId: string) => void;
    onRunId?: (runId: string) => void;
  } = {},
) {
  let content = '';
  let reasoningContent = '';
  try {
    await chatStream(data, (chunk) => {
      content += chunk;
    }, {
      onAssistantMessageId: options.onAssistantMessageId,
      onEvent: (event) => {
        if (event.reasoningContent)
          reasoningContent += event.reasoningContent;
        options.onEvent?.(event);
      },
      onInputMessageId: options.onInputMessageId,
      onRunId: options.onRunId,
    });
  } catch (error) {
    return {
      content,
      errorMessage: toGenerationError(error).message,
      reasoningContent: reasoningContent || undefined,
      success: false,
    } satisfies ChatApi.ChatResponse;
  }
  return {
    content,
    reasoningContent: reasoningContent || undefined,
    success: true,
  } satisfies ChatApi.ChatResponse;
}

async function chatStream(
  data: ChatApi.ChatRequest,
  onMessage: (text: string) => void,
  options: {
    onAssistantMessageId?: (messageId: string) => void;
    onEvent?: (
      event: ChatApi.ChatResponse & {
        payload?: string;
        type?: string;
        usage?: ChatApi.GenerationUsage;
      },
    ) => void;
    onInputMessageId?: (messageId: string) => void;
    onProgress?: (message: string) => void;
    onRunId?: (runId: string) => void;
    signal?: AbortSignal;
  } = {},
): Promise<string> {
  if (data.appId && data.sceneType === 'agent') {
    // Agent executions never emit DELTA frames (no node produces
    // StreamingOutput), so there is nothing to render incrementally: report
    // progress while waiting and deliver the whole answer on COMPLETED.
    const startedAt = Date.now();
    const elapsedSeconds = () =>
      Math.max(0, Math.round((Date.now() - startedAt) / 1000));
    const conversationId =
      data.conversationId ??
      (
        await createConversation({
          model: data.model,
          platform: data.platform,
          sceneType: 'agent',
        })
      ).id;
    const token = useAccessStore().accessToken;
    const baseURL = requestClient.getBaseUrl() ?? '';
    const response = await fetch(
      `${baseURL}/api/conversation/conversations/${conversationId}/agent-executions`,
      {
        method: 'POST',
        headers: {
          Accept: 'text/event-stream',
          Authorization: token ? `Bearer ${token}` : '',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          appId: data.appId,
          appVersionId: data.appVersionId,
          prompt: data.prompt,
          sourceMessageId: data.sourceMessageId,
        }),
        signal: options.signal,
      },
    );
    await assertStreamResponseOk(response);
    let runId = '';
    let terminal = '';
    let failureMessage = '';
    await consumeEventStream(
      response,
      (frame) => {
        const event = JSON.parse(frame.data) as {
          assistantMessageId?: string;
          content?: string;
          error?: string;
          executionId?: string;
          inputMessageId?: string;
          message?: string;
          output?: unknown;
          runtimeRunId?: string;
          status?: string;
        };
        if (event.status === 'STARTED') {
          runId = event.runtimeRunId ?? event.executionId ?? '';
          if (runId) options.onRunId?.(runId);
          if (event.inputMessageId)
            options.onInputMessageId?.(event.inputMessageId);
          options.onProgress?.('Agent 已开始执行，正在等待结果…');
        } else if (event.status === 'HEARTBEAT') {
          options.onProgress?.(
            `Agent 执行中，已等待 ${elapsedSeconds()} 秒…`,
          );
        } else if (event.status === 'DELTA') {
          // Incremental agent output is not produced by the backend; never
          // render it token by token, only note that work is in progress.
          options.onProgress?.(
            `Agent 执行中，已等待 ${elapsedSeconds()} 秒…`,
          );
        } else if (event.status === 'COMPLETED') {
          terminal = 'COMPLETED';
          if (event.assistantMessageId)
            options.onAssistantMessageId?.(event.assistantMessageId);
          const output =
            typeof event.output === 'string'
              ? event.output
              : event.output &&
                  typeof event.output === 'object' &&
                  'content' in event.output &&
                  typeof event.output.content === 'string'
                ? event.output.content
                : JSON.stringify(event.output ?? '');
          if (output) onMessage(output);
        } else if (event.status === 'FAILED' || event.status === 'CANCELLED') {
          terminal = event.status;
          failureMessage = event.error ?? event.message ?? '';
        } else if (event.status === 'PAUSED') {
          terminal = 'PAUSED';
          if (event.assistantMessageId)
            options.onAssistantMessageId?.(event.assistantMessageId);
          onMessage('工具调用等待审批，请前往工具审批页面处理。');
        }
      },
      options.signal,
    );
    if (terminal === 'CANCELLED') {
      throw new DOMException('Aborted', 'AbortError');
    }
    if (terminal === 'PAUSED') return runId;
    if (terminal !== 'COMPLETED') {
      throw new GenerationError(
        `Agent 执行失败：${failureMessage || terminal || 'UNKNOWN'}`,
        { errorCode: failureMessage || undefined },
      );
    }
    return runId;
  }
  const conversation = data.conversationId
    ? { id: data.conversationId }
    : await requestClient.post<{ id: string }>(
        '/api/conversation/conversations',
        {
          platform: data.platform,
          model: data.model,
          sceneType: data.sceneType ?? 'chat',
        },
        {
          headers: { 'Idempotency-Key': crypto.randomUUID() },
          ...(options.signal ? { signal: options.signal } : {}),
        },
      );
  const run = await requestClient.post<{
    assistantMessageId?: string;
    id: string;
    inputMessageId?: string;
  }>(
    `/api/conversation/conversations/${conversation.id}/generations`,
    {
      content: data.prompt,
      platform: data.platform,
      model: data.model,
    },
    {
      headers: { 'Idempotency-Key': crypto.randomUUID() },
      ...(options.signal ? { signal: options.signal } : {}),
    },
  );
  if (run.inputMessageId) options.onInputMessageId?.(run.inputMessageId);
  if (run.assistantMessageId)
    options.onAssistantMessageId?.(run.assistantMessageId);
  options.onRunId?.(run.id);
  await streamGeneration(run.id, onMessage, options.signal, options.onEvent);
  return run.id;
}

async function streamGeneration(
  generationId: string,
  onMessage: (text: string) => void,
  signal?: AbortSignal,
  onEvent?: (
    event: ChatApi.ChatResponse & {
      payload?: string;
      type?: string;
      usage?: ChatApi.GenerationUsage;
    },
  ) => void,
): Promise<void> {
  // Reconnect budget is wall-clock time, not a round count: the runtime
  // branch waits up to 30s per round, while the non-runtime branch returns
  // its persisted events immediately and would otherwise burn through a
  // round-based budget in seconds. Rounds that deliver no new event
  // (lastEventId does not advance) end the wait early instead of spinning.
  const STREAM_DEADLINE_MS = 15 * 60 * 1000;
  const MAX_IDLE_ROUNDS = 5;
  const startedAt = Date.now();
  let lastEventId = '-1';
  let terminal = false;
  let idleRounds = 0;
  while (!terminal) {
    if (Date.now() - startedAt >= STREAM_DEADLINE_MS || idleRounds >= MAX_IDLE_ROUNDS)
      throw new Error('Generation stream ended before a terminal event');
    const accessStore = useAccessStore();
    const token = accessStore.accessToken;
    const baseURL = requestClient.getBaseUrl() ?? '';
    const response = await fetch(
      `${baseURL}/api/conversation/generations/${generationId}/events?afterSeq=${encodeURIComponent(lastEventId)}&follow=true&waitMs=30000`,
      {
        headers: {
          Accept: 'text/event-stream',
          Authorization: token ? `Bearer ${token}` : '',
          'Content-Type': 'application/json',
          ...(lastEventId !== '-1' ? { 'Last-Event-ID': lastEventId } : {}),
        },
        method: 'GET',
        signal,
      },
    );
    await assertStreamResponseOk(response);
    const lastEventIdBefore = lastEventId;
    await consumeEventStream(
      response,
      ({ data: eventData, id }) => {
        if (id) lastEventId = id;
        if (!eventData || eventData === '[DONE]') return;
        const payload = JSON.parse(eventData) as ChatApi.GenerationEvent;
        if (
          !payload ||
          typeof payload.type !== 'string' ||
          typeof payload.payload !== 'string'
        ) {
          throw new Error('Invalid generation event');
        }
        onEvent?.({
          content: payload.type === 'DELTA' ? payload.payload : '',
          payload: payload.payload,
          reasoningContent:
            payload.type === 'REASONING_DELTA' ? payload.payload : undefined,
          success: payload.type !== 'FAILED' && payload.type !== 'CANCELLED',
          type: payload.type,
          usage:
            payload.type === 'USAGE'
              ? parseUsagePayload(payload.payload)
              : undefined,
        });
        if (payload.type === 'DELTA' && payload.payload)
          onMessage(payload.payload);
        if (payload.type === 'COMPLETED') terminal = true;
        if (payload.type === 'FAILED')
          throw new GenerationError(payload.payload || 'Generation failed', {
            errorCode: payload.payload || undefined,
          });
        if (payload.type === 'CANCELLED')
          throw new DOMException('Generation cancelled', 'AbortError');
      },
      signal,
    );
    idleRounds = lastEventId !== lastEventIdBefore ? 0 : idleRounds + 1;
    if (!terminal) await waitForReconnect(signal, 250);
  }
}

function waitForReconnect(signal: AbortSignal | undefined, delay: number) {
  return new Promise<void>((resolve, reject) => {
    let settled = false;
    const timer = globalThis.setTimeout(onTimeout, delay);

    const cleanup = () => {
      globalThis.clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    };
    const settle = (callback: () => void) => {
      if (settled) return;
      settled = true;
      cleanup();
      callback();
    };
    const onAbort = () =>
      settle(() => reject(new DOMException('Aborted', 'AbortError')));
    function onTimeout() {
      settle(resolve);
    }

    if (signal?.aborted) onAbort();
    else signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export {
  cancelGeneration,
  chat,
  chatStream,
  createConversation,
  editMessage,
  getConversationMessages,
  getModelOptions,
  getPromptPreview,
  listBranches,
  listConversations,
  retryGeneration,
  setActiveLeaf,
  streamGeneration,
};
