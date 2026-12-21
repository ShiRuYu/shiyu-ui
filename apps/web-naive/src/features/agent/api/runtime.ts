import { useAccessStore } from '@vben/stores';

import { requestClient } from '#/shared/api/request';
import { consumeEventStream } from '#/shared/api/stream';

import { assertStreamResponseOk } from './agent';

export type RuntimeMode = 'agent' | 'chat' | 'rag';

export interface AiAppSummary {
  id: string;
  name: string;
  description?: string;
  status?: string;
  publishedVersionId?: null | string;
}

export interface AiAppVersionSummary {
  id: string;
  appId: string;
  version: string;
  status: string;
  configJson?: string;
  publishedAt?: null | string;
}

/** Event types the backend emits (`AiRunEventType`); see generated schema. */
export type AiRunEventType =
  | 'RUN_STARTED'
  | 'TURN_STARTED'
  | 'TURN_COMPLETED'
  | 'STEP_STARTED'
  | 'STEP_COMPLETED'
  | 'PROMPT_ASSEMBLED'
  | 'RETRIEVAL_STARTED'
  | 'RETRIEVAL_COMPLETED'
  | 'MODEL_STARTED'
  | 'MODEL_BLOCK_STARTED'
  | 'MODEL_DELTA'
  | 'MODEL_REASONING_DELTA'
  | 'MODEL_TOOL_CALL_DELTA'
  | 'MODEL_BLOCK_COMPLETED'
  | 'TOOL_REQUESTED'
  | 'TOOL_APPROVAL_REQUIRED'
  | 'TOOL_APPROVAL_DECIDED'
  | 'TOOL_COMPLETED'
  | 'MEMORY_READ'
  | 'MEMORY_WRITE'
  | 'MODEL_USAGE'
  | 'MODEL_COMPLETED'
  | 'RUN_COMPLETED'
  | 'RUN_FAILED'
  | 'RUN_CANCELLED';

export const RUN_TERMINAL_EVENT_TYPES: readonly AiRunEventType[] = [
  'RUN_COMPLETED',
  'RUN_FAILED',
  'RUN_CANCELLED',
];

export function isRunTerminalEventType(type?: string): boolean {
  return (RUN_TERMINAL_EVENT_TYPES as readonly string[]).includes(type ?? '');
}

export interface AiRunEvent {
  runId: string;
  seq: number;
  type: AiRunEventType | string;
  /** Raw payload as the backend sends it: a JSON string (default `"{}"`). */
  payload?: string;
  /** `payload` parsed once (object, or the raw string when not JSON). */
  payloadData?: unknown;
  executionId?: string;
  generationId?: string;
  conversationId?: string;
  stepId?: string;
  turnId?: string;
  parentEventSeq?: number;
  createdAt?: string;
}

/** Parse an `AiRunEvent.payload` JSON string; returns the raw string when it is not JSON. */
export function parseRunEventPayload(event: AiRunEvent): unknown {
  if (typeof event.payload !== 'string' || !event.payload) return undefined;
  try {
    return JSON.parse(event.payload) as unknown;
  } catch {
    return event.payload;
  }
}

export interface AiRunSummary {
  id: string;
  sourceType?: string;
  model?: string;
  status: string;
  promptTokens?: number;
  completionTokens?: number;
  createdAt?: string;
  completedAt?: string;
  errorCode?: string;
}

export interface ModelProviderCapability {
  provider: string;
  model: string;
  features?: string[];
  contextWindow?: number;
  healthy?: boolean;
}

/**
 * 与后端 `ToolApproval` record / 生成的 OpenAPI 对齐：有 `expiresAt`（创建
 * +300s）、`createdAt`/`decidedAt`，没有 `reason`。
 */
export type ToolApprovalStatus =
  | 'APPROVED'
  | 'CLAIMED'
  | 'COMPLETED'
  | 'EXPIRED'
  | 'NOT_EXECUTED'
  | 'PENDING'
  | 'REJECTED';

export interface ToolApproval {
  id: string;
  runId: string;
  toolName: string;
  status: ToolApprovalStatus | string;
  argumentsRedacted?: string;
  createdAt?: string;
  decidedAt?: string;
  /** Approval expiry (createdAt + 300s on the backend); drives the countdown UI. */
  expiresAt?: string;
  ownerUserId?: number;
  tenantId?: number;
}
export type RuntimeApproval = ToolApproval;

/** Milliseconds until an approval expires (<= 0 means already expired). */
export function getApprovalRemainingMs(
  approval: ToolApproval,
  now = Date.now(),
): number {
  if (!approval.expiresAt) return Number.NaN;
  return Date.parse(approval.expiresAt) - now;
}

export async function listRuntimeApps() {
  return requestClient.get<AiAppSummary[]>('/api/agent/apps');
}

export async function createRuntimeApp(data: {
  description?: string;
  name: string;
}) {
  return requestClient.post<AiAppSummary>('/api/agent/apps', data);
}

export async function deleteRuntimeApp(appId: string) {
  return requestClient.delete(`/api/agent/apps/${appId}`);
}

export async function listRuntimeRuns(limit = 50) {
  return requestClient.get<AiRunSummary[]>('/api/agent/runs', {
    params: { limit },
  });
}

export async function listModelProviders() {
  return requestClient.get<ModelProviderCapability[]>('/api/model/providers');
}

export async function listRuntimeAppVersions(appId: string) {
  return requestClient.get<AiAppVersionSummary[]>(
    `/api/agent/apps/${appId}/versions`,
  );
}

export async function createRuntimeAppVersion(
  appId: string,
  data: { configJson?: string; version: string },
) {
  return requestClient.post<AiAppVersionSummary>(
    `/api/agent/apps/${appId}/versions`,
    data,
  );
}

export async function publishRuntimeAppVersion(
  appId: string,
  versionId: string,
) {
  return requestClient.post<AiAppVersionSummary>(
    `/api/agent/apps/${appId}/versions/${versionId}/publish`,
  );
}

export async function archiveRuntimeAppVersion(
  appId: string,
  versionId: string,
) {
  return requestClient.post<AiAppVersionSummary>(
    `/api/agent/apps/${appId}/versions/${versionId}/archive`,
  );
}

export async function getRuntimeRunEvents(runId: string, afterSeq = 0) {
  return requestClient.get<AiRunEvent[]>(
    `/api/agent/runs/${runId}/event-history`,
    {
      params: { afterSeq },
    },
  );
}

export async function cancelRuntimeRun(runId: string) {
  return requestClient.post<unknown>(`/api/agent/runs/${runId}/cancel`);
}

/** Lets the cancellation request finish while the page is closing. */
export function cancelRuntimeRunOnUnload(runId: string) {
  const token = useAccessStore().accessToken;
  const baseURL = requestClient.getBaseUrl() ?? '';
  return fetch(
    `${baseURL}/api/agent/runs/${encodeURIComponent(runId)}/cancel`,
    {
      method: 'POST',
      headers: { Authorization: token ? `Bearer ${token}` : '' },
      keepalive: true,
    },
  );
}

export async function getRuntimeRun(runId: string) {
  return requestClient.get<AiRunSummary>(
    `/api/agent/runs/${encodeURIComponent(runId)}`,
  );
}

export interface RuntimeEventStreamOptions {
  /** Resume cursor; events with `seq <= afterSeq` are skipped. */
  afterSeq?: number;
  lastEventId?: string | number;
  signal?: AbortSignal;
  waitMs?: number;
  /** Max SSE (re)connections before giving up (default 5). */
  maxRounds?: number;
  onTerminal?: (event: AiRunEvent) => void;
}

/**
 * Follow a generation's runtime events until a terminal event
 * (`RUN_COMPLETED` / `RUN_FAILED` / `RUN_CANCELLED`).
 *
 * The first argument is a **generationId** (the `POST /generations` id the
 * chat stream returns), not a run id — the backend resolves it to its run
 * internally. It is deliberately *not* named `runId` (P1-12): callers that
 * hold a run id must use `getRuntimeRunEvents(runId, afterSeq)` instead.
 *
 * The server ends a follow stream after `waitMs` (default 30s) even when the
 * run is still going, so one pass cannot tell "finished" from "timed out".
 * This keeps the maximum seen `seq`, sends it back as `afterSeq` plus a
 * `Last-Event-ID` header, and re-opens the stream; between passes it also
 * pulls the durable history (`getRuntimeRunEvents`) so events missed during
 * a drop are still delivered in order. Duplicate/late frames (`seq <=
 * cursor`) are skipped. Returns whether a terminal event was observed.
 */
export async function streamGenerationRuntimeEvents(
  generationId: string,
  onEvent: (event: AiRunEvent) => void,
  signalOrOptions?: AbortSignal | RuntimeEventStreamOptions,
): Promise<{ lastSeq: number; terminal: boolean }> {
  const options: RuntimeEventStreamOptions =
    signalOrOptions instanceof AbortSignal
      ? { signal: signalOrOptions }
      : (signalOrOptions ?? {});
  const signal = options.signal;
  const waitMs = options.waitMs ?? 30000;
  const maxRounds = options.maxRounds ?? 5;
  const token = useAccessStore().accessToken;
  const baseURL = requestClient.getBaseUrl() ?? '';
  let cursor = Math.max(0, options.afterSeq ?? 0);
  let lastEventId = options.lastEventId;
  let lastRunId: string | undefined;
  let terminal = false;

  const dispatch = (raw: AiRunEvent) => {
    const seq =
      typeof raw.seq === 'number' && Number.isFinite(raw.seq)
        ? raw.seq
        : Number.NaN;
    if (Number.isFinite(seq)) {
      if (seq <= cursor) return false;
      cursor = seq;
      lastEventId = seq;
    }
    if (raw.runId) lastRunId = raw.runId;
    const event: AiRunEvent = { ...raw, payloadData: parseRunEventPayload(raw) };
    onEvent(event);
    if (isRunTerminalEventType(event.type)) {
      terminal = true;
      options.onTerminal?.(event);
    }
    return true;
  };

  for (let round = 0; round < maxRounds && !terminal; round += 1) {
    if (signal?.aborted) break;
    const url =
      `${baseURL}/api/agent/generations/${encodeURIComponent(generationId)}/runtime-events` +
      `?follow=true&waitMs=${waitMs}&afterSeq=${cursor}`;
    const headers: Record<string, string> = {
      Accept: 'text/event-stream',
      Authorization: token ? `Bearer ${token}` : '',
    };
    if (lastEventId !== undefined && lastEventId !== '') {
      headers['Last-Event-ID'] = String(lastEventId);
    }
    const response = await fetch(url, { headers, signal });
    await assertStreamResponseOk(response);
    await consumeEventStream(
      response,
      ({ data, id: eventId }) => {
        if (!data || data === '[DONE]') return;
        try {
          const parsed = JSON.parse(data) as AiRunEvent;
          if (typeof parsed.seq !== 'number' && eventId) {
            parsed.seq = Number(eventId);
          }
          dispatch(parsed);
        } catch {
          // Ignore malformed intermediary frames; the durable generation stream remains authoritative.
        }
      },
      signal,
    );
    if (terminal || signal?.aborted) break;
    // Fill any gap the dropped stream left, from the durable history.
    if (lastRunId) {
      try {
        const missed = (await getRuntimeRunEvents(lastRunId, cursor)) ?? [];
        const list = Array.isArray(missed) ? missed : [];
        for (const event of list) dispatch(event);
      } catch {
        // History is best-effort; the next SSE pass resumes from `cursor`.
      }
    }
  }

  return { lastSeq: cursor, terminal };
}

export async function listRunApprovals(runId: string) {
  return requestClient.get<ToolApproval[]>(
    `/api/agent/runs/${runId}/approvals`,
  );
}

export async function listRuntimeApprovals() {
  return requestClient.get<RuntimeApproval[]>('/api/agent/approvals');
}

export async function decideApproval(
  id: string,
  decision: 'approve' | 'reject',
) {
  return requestClient.post<ToolApproval>(
    `/api/agent/approvals/${id}/${decision}`,
  );
}

export async function approveAndResumeTool(id: string) {
  return requestClient.post<ToolApproval>(
    `/api/agent/approvals/${id}/approve-and-resume`,
  );
}

export async function rejectAndCancelTool(id: string) {
  return requestClient.post<ToolApproval>(
    `/api/agent/approvals/${id}/reject-and-cancel`,
  );
}

export async function confirmClaimedToolSuccess(id: string) {
  return requestClient.post<ToolApproval>(
    `/api/agent/approvals/${id}/confirm-completed`,
    { externalSuccessConfirmed: true },
  );
}

export async function confirmClaimedToolNotExecuted(id: string) {
  return requestClient.post<ToolApproval>(
    `/api/agent/approvals/${id}/confirm-not-executed`,
    { externalNonExecutionConfirmed: true },
  );
}
