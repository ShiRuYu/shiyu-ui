import { requestClient } from '#/shared/api/request';
import { consumeEventStream } from '#/shared/api/stream';

export namespace AgentApi {
  export interface AgentVersion {
    createdAt?: string;
    description?: string;
    graph?: any;
    versionNumber: string;
  }

  export interface AgentDefinition {
    agentId: string;
    createdAt?: string;
    currentVersion?: string;
    description?: string;
    name: string;
    updatedAt?: string;
    versions?: AgentVersion[];
  }
}

/** Identifiers the streaming endpoint reports for a run. */
export interface AgentStreamMeta {
  executionId?: string;
  runtimeRunId?: string;
}

export interface AgentStreamResult extends AgentStreamMeta {
  output?: string;
}

/**
 * Read a native-fetch error body before throwing, so the backend Result
 * message survives instead of a bare `Stream error: <status>`.
 */
async function readStreamErrorMessage(response: Response): Promise<string> {
  try {
    const text = await response.text();
    if (!text) return `Stream error: ${response.status}`;
    try {
      const body = JSON.parse(text) as Record<string, any>;
      const message = body?.message ?? body?.error;
      return typeof message === 'string' && message
        ? message
        : `Stream error: ${response.status}`;
    } catch {
      return text;
    }
  } catch {
    return `Stream error: ${response.status}`;
  }
}

/**
 * Native fetch bypasses the requestClient refresh/re-auth interceptors, and
 * token refresh is disabled product-wide (`enableRefreshToken: false`), so a
 * 401 on a stream triggers the same re-authentication path the interceptor
 * uses (clear token, log out without a second protected request). Best
 * effort: the 401 error itself is still thrown to the caller.
 */
async function handleStreamUnauthorized(): Promise<void> {
  try {
    const { useAccessStore } = await import('@vben/stores');
    useAccessStore().setAccessToken(null);
    const { useAuthStore } = await import('#/store');
    await useAuthStore().logout(true, false);
  } catch {
    // Re-authentication is best-effort; the caller still sees the 401 error.
  }
}

async function assertStreamResponseOk(response: Response): Promise<void> {
  if (response.ok) return;
  const message = await readStreamErrorMessage(response);
  if (response.status === 401) await handleStreamUnauthorized();
  throw new Error(message);
}

/** Execute an Agent synchronously. */
async function executeAgent(
  agentId: string,
  data?: Record<string, any>,
  options: { signal?: AbortSignal } = {},
) {
  const requestOptions: { params: { agentId: string }; signal?: AbortSignal } =
    {
      params: { agentId },
    };
  if (options.signal) requestOptions.signal = options.signal;
  return requestClient.post<Record<string, any>>(
    '/api/agent/executions/execute',
    data,
    requestOptions,
  );
}

/**
 * Execute an Agent over SSE.
 *
 * Backend frames are `Result<Map>` (`Flux<Result<Map>>` from
 * `ExecutionController.executeStream`): each frame's `data` is
 * `{executionId, data: {...}}` and the inner map carries
 * `{status: "DELTA", content: chunk}` per chunk and
 * `{status: "COMPLETED", output: ...}` on completion. Only `content` /
 * `output` are forwarded as text; anything else is ignored instead of being
 * JSON-dumped into the answer. A frame with `code !== 200` or
 * `success === false` throws with the backend `message`. Resolves with the
 * run identifiers so the caller can cancel / resume / show them.
 */
async function executeAgentStream(
  agentId: string,
  data: Record<string, any>,
  onMessage: (chunk: string) => void,
  options: {
    onMeta?: (meta: AgentStreamMeta) => void;
    signal?: AbortSignal;
  } = {},
): Promise<AgentStreamResult> {
  const { useAccessStore } = await import('@vben/stores');
  const accessStore = useAccessStore();
  const token = accessStore.accessToken;
  const baseURL = requestClient.getBaseUrl() ?? '';
  const response = await fetch(
    `${baseURL}/api/agent/executions/execute-stream?agentId=${encodeURIComponent(agentId)}`,
    {
      body: JSON.stringify(data),
      headers: {
        Accept: 'text/event-stream',
        Authorization: token ? `Bearer ${token}` : '',
        'Content-Type': 'application/json',
      },
      method: 'POST',
      signal: options.signal,
    },
  );

  await assertStreamResponseOk(response);

  const meta: AgentStreamMeta = {};
  let output: string | undefined;
  const emitMeta = () => options.onMeta?.({ ...meta });

  await consumeEventStream(
    response,
    ({ data: eventData }) => {
      if (!eventData || eventData === '[DONE]') return;
      let event: Record<string, any>;
      try {
        event = JSON.parse(eventData) as Record<string, any>;
      } catch {
        onMessage(eventData);
        return;
      }
      if (
        (typeof event.code === 'number' && event.code !== 200) ||
        event.success === false
      ) {
        throw new Error(
          typeof event.message === 'string' && event.message
            ? event.message
            : `Agent 执行失败 (code: ${event.code ?? 'unknown'})`,
        );
      }
      // Unwrap Result.data -> {executionId, data: <lifecycle map>}.
      const envelope = (event.data ?? {}) as Record<string, any>;
      const inner = (envelope.data ?? {}) as Record<string, any>;
      if (typeof envelope.executionId === 'string') {
        meta.executionId = envelope.executionId;
      }
      if (typeof inner.executionId === 'string') {
        meta.executionId = inner.executionId;
      }
      if (typeof inner.runtimeRunId === 'string') {
        meta.runtimeRunId = inner.runtimeRunId;
      }
      emitMeta();
      const status = inner.status as string | undefined;
      if (status === 'DELTA') {
        if (typeof inner.content === 'string') onMessage(inner.content);
        return;
      }
      if (status === 'COMPLETED') {
        const completed = inner.output;
        output =
          typeof completed === 'string'
            ? completed
            : JSON.stringify(completed ?? '', null, 2);
        onMessage(output);
        return;
      }
      // STARTED / PAUSED / node-state frames carry no user-visible text.
      if (status !== undefined) return;
      if (typeof inner.content === 'string') onMessage(inner.content);
      else if (typeof inner.output === 'string') onMessage(inner.output);
    },
    options.signal,
  );

  return { ...meta, output };
}

/** Cancel a running execution on the server (then abort the local stream). */
async function cancelExecution(executionId: string) {
  return requestClient.post('/api/agent/executions/cancel', null, {
    params: { executionId },
  });
}

/** Pause a running execution on the server. */
async function pauseExecution(executionId: string) {
  return requestClient.post('/api/agent/executions/pause', null, {
    params: { executionId },
  });
}

/** Resume a paused execution on the server. */
async function resumeExecution(executionId: string) {
  return requestClient.post<Record<string, any>>(
    '/api/agent/executions/resume',
    null,
    { params: { executionId } },
  );
}

/** Read the current status of an execution. */
async function getExecutionStatus(executionId: string) {
  return requestClient.get<Record<string, any>>('/api/agent/executions/status', {
    params: { executionId },
  });
}

export {
  assertStreamResponseOk,
  cancelExecution,
  executeAgent,
  executeAgentStream,
  getExecutionStatus,
  pauseExecution,
  readStreamErrorMessage,
  resumeExecution,
};
