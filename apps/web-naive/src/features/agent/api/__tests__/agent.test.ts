import { beforeEach, describe, expect, it, vi } from 'vitest';

const requestMock = vi.hoisted(() => ({
  delete: vi.fn(),
  get: vi.fn(),
  getBaseUrl: vi.fn<() => string | undefined>(() => 'https://api.example.test'),
  post: vi.fn(),
  put: vi.fn(),
}));

const consumeStreamMock = vi.hoisted(() => vi.fn());

vi.mock('#/shared/api/request', () => ({ requestClient: requestMock }));
vi.mock('#/shared/api/stream', () => ({
  consumeEventStream: consumeStreamMock,
}));
vi.mock('@vben/stores', () => ({
  useAccessStore: () => ({ accessToken: 'agent-token' }),
}));

import * as adminApi from '../admin';
import {
  executeAgent,
  executeAgentStream,
} from '../agent';
import * as graphApi from '../graph';
import * as intentApi from '../intent-def';
import * as nodeTypeApi from '../node-type';
import * as runtimeApi from '../runtime';
import * as versionApi from '../version';

describe('agent feature transport facade', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requestMock.get.mockResolvedValue({ data: [] });
    requestMock.post.mockResolvedValue({ data: { ok: true } });
    requestMock.put.mockResolvedValue({ data: { ok: true } });
    requestMock.delete.mockResolvedValue({ data: { ok: true } });
    consumeStreamMock.mockImplementation(async (_response, onEvent) => {
      onEvent({
        data: '{"code":200,"success":true,"data":{"executionId":"exec-1","data":{"status":"DELTA","content":"hello"}}}',
      });
      onEvent({ data: 'plain chunk' });
      onEvent({ data: '[DONE]' });
    });
  });

  it('maps Agent execution commands to the domain API', async () => {
    await executeAgent('agent-1', { query: 'hello' });

    expect(requestMock.post).toHaveBeenNthCalledWith(
      1,
      '/api/agent/executions/execute',
      { query: 'hello' },
      { params: { agentId: 'agent-1' } },
    );
  });

  it('streams execution output by unwrapping Result frames', async () => {
    requestMock.getBaseUrl.mockReturnValueOnce(undefined);
    consumeStreamMock.mockImplementationOnce(async (_response, onEvent) => {
      onEvent({
        data: '{"code":200,"success":true,"data":{"executionId":"exec-1","data":{"status":"DELTA","content":"hel"}}}',
      });
      onEvent({
        data: '{"code":200,"success":true,"data":{"executionId":"exec-1","data":{"status":"COMPLETED","output":"lo","runtimeRunId":"run-1"}}}',
      });
      onEvent({ data: '[DONE]' });
    });
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(''));
    const chunks: string[] = [];

    const result = await executeAgentStream('agent-1', { query: 'hello' }, (chunk) =>
      chunks.push(chunk),
    );

    expect(fetch).toHaveBeenCalledWith(
      '/api/agent/executions/execute-stream?agentId=agent-1',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: 'Bearer agent-token',
          Accept: 'text/event-stream',
        }),
      }),
    );
    expect(chunks).toEqual(['hel', 'lo']);
    expect(result.executionId).toBe('exec-1');
    expect(result.runtimeRunId).toBe('run-1');
  });

  it('surfaces backend failure frames instead of rendering them', async () => {
    consumeStreamMock.mockImplementationOnce(async (_response, onEvent) => {
      onEvent({
        data: '{"code":500,"success":false,"message":"boom","data":null}',
      });
    });
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(''));

    await expect(
      executeAgentStream('agent-1', { query: 'hello' }, () => {}),
    ).rejects.toThrow('boom');
  });

  it('passes an abort signal to synchronous execution requests', async () => {
    const controller = new AbortController();

    await executeAgent(
      'agent-1',
      { query: 'hello' },
      { signal: controller.signal },
    );

    expect(requestMock.post).toHaveBeenCalledWith(
      '/api/agent/executions/execute',
      { query: 'hello' },
      { params: { agentId: 'agent-1' }, signal: controller.signal },
    );
  });

  it('covers agent administration, graph, version and runtime facades explicitly', async () => {
    const payload = {} as any;
    await adminApi.getAgentPage({ page: 1, pageSize: 10, name: 'Tutor' });
    await adminApi.getAgentById(1);
    await adminApi.getAgentListAll();
    await adminApi.createAgent(payload);
    await adminApi.updateAgent(1, payload);
    await adminApi.deleteAgent(1);
    await adminApi.toggleAgentStatus(1, 1);

    expect(requestMock.get).toHaveBeenCalledWith('/api/agent/agents', {
      params: { pageNo: 1, pageSize: 10, name: 'Tutor', status: undefined },
    });
    expect(requestMock.get).toHaveBeenCalledWith('/api/agent/agents/1');
    expect(requestMock.post).toHaveBeenCalledWith('/api/agent/agents', payload);
    expect(requestMock.put).toHaveBeenCalledWith(
      '/api/agent/agents/1',
      payload,
    );
    expect(requestMock.delete).toHaveBeenCalledWith('/api/agent/agents/1');
    expect(requestMock.post).toHaveBeenCalledWith(
      '/api/agent/agents/status',
      null,
      { params: { id: 1, status: 1 } },
    );

    await graphApi.getGraphConfig('agent-1', 2);
    await graphApi.updateGraphConfig('agent-1', 2, payload);
    await graphApi.validateGraphConfig('agent-1', 2, payload);
    await graphApi.addNode('agent-1', 2, payload);
    await graphApi.updateNode('agent-1', 2, 'node-1', payload);
    await graphApi.deleteNode('agent-1', 2, 'node-1');
    await graphApi.addEdge('agent-1', 2, payload);
    await graphApi.deleteEdge('agent-1', 2, 'node-1', 'node-2');
    await graphApi.getCanvasConfig('agent-1', 2);
    await graphApi.updateCanvasConfig('agent-1', 2, '{}');

    await intentApi.getIntentDefPage();
    await intentApi.createIntentDef({
      agentId: 'agent-1',
      code: 'CHITCHAT',
      name: '闲聊',
    });
    await intentApi.updateIntentDef(1, {
      agentId: 'agent-1',
      code: 'CHITCHAT',
      name: '闲聊',
    });
    await intentApi.deleteIntentDef(1);
    await intentApi.batchDeleteIntentDef([1, 2]);
    await nodeTypeApi.getNodeTypes();
    await nodeTypeApi.getNodeType('TOOL');

    await versionApi.getVersionList('agent-1');
    await versionApi.getVersionDetail('agent-1', 2);
    await versionApi.createVersion('agent-1', payload);
    await versionApi.updateVersion('agent-1', 2, payload);
    await versionApi.deleteVersion('agent-1', 2);
    await versionApi.publishVersion('agent-1', 2);
    await versionApi.archiveVersion('agent-1', 2);
    await versionApi.activateVersion('agent-1', 2);
    await versionApi.copyVersion('agent-1', 2, payload);

    expect(requestMock.get).toHaveBeenCalledWith(
      '/api/agent/agents/agent-1/versions',
    );
    expect(requestMock.get).toHaveBeenCalledWith(
      '/api/agent/agents/agent-1/versions/2',
    );
    expect(requestMock.post).toHaveBeenCalledWith(
      '/api/agent/agents/agent-1/versions',
      payload,
    );
    expect(requestMock.put).toHaveBeenCalledWith(
      '/api/agent/agents/agent-1/versions/2',
      payload,
    );
    expect(requestMock.delete).toHaveBeenCalledWith(
      '/api/agent/agents/agent-1/versions/2',
    );

    await runtimeApi.listRuntimeApps();
    await runtimeApi.createRuntimeApp({ name: 'Tutor' });
    await runtimeApi.listRuntimeRuns();
    await runtimeApi.listRuntimeRuns(10);
    await runtimeApi.listModelProviders();
    await runtimeApi.listRuntimeAppVersions('app-1');
    await runtimeApi.createRuntimeAppVersion('app-1', { version: 'v1' });
    await runtimeApi.publishRuntimeAppVersion('app-1', 'v1');
    await runtimeApi.archiveRuntimeAppVersion('app-1', 'v1');
    await runtimeApi.getRuntimeRunEvents('run-1');
    await runtimeApi.getRuntimeRunEvents('run-1', 4);
    await runtimeApi.cancelRuntimeRun('run-1');
    await runtimeApi.listRunApprovals('run-1');
    await runtimeApi.listRuntimeApprovals();
    await runtimeApi.decideApproval('approval-1', 'approve');
    await runtimeApi.confirmClaimedToolSuccess('approval-1');
    await runtimeApi.confirmClaimedToolNotExecuted('approval-1');

    const event = vi.fn();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('chunk')),
    );
    consumeStreamMock.mockImplementation(async (_response, onEvent) => {
      onEvent({ data: '{"runId":"run-1","seq":1,"type":"TOKEN"}' });
      onEvent({ data: '{' });
      onEvent({ data: '[DONE]' });
    });
    await runtimeApi.streamGenerationRuntimeEvents('generation-1', event);
    expect(requestMock.get).toHaveBeenCalled();
    expect(requestMock.post).toHaveBeenCalled();
    expect(requestMock.post).toHaveBeenCalledWith(
      '/api/agent/approvals/approval-1/confirm-completed',
      { externalSuccessConfirmed: true },
    );
    expect(requestMock.post).toHaveBeenCalledWith(
      '/api/agent/approvals/approval-1/confirm-not-executed',
      { externalNonExecutionConfirmed: true },
    );
    expect(event).toHaveBeenCalledWith({
      runId: 'run-1',
      seq: 1,
      type: 'TOKEN',
    });
  });

  it('uses the backend pageNo parameter for intent definitions', async () => {
    await intentApi.getIntentDefPage({
      page: 3,
      pageSize: 25,
      category: 'faq',
    });

    expect(requestMock.get).toHaveBeenCalledWith('/api/agent/intents', {
      params: { pageNo: 3, pageSize: 25, category: 'faq' },
    });
  });

  it('keeps the authenticated Agent cancellation alive through page unload', async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    await runtimeApi.cancelRuntimeRunOnUnload('run/1');

    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
      'https://api.example.test/api/agent/runs/run%2F1/cancel',
      {
        method: 'POST',
        headers: { Authorization: 'Bearer agent-token' },
        keepalive: true,
      },
    );
  });

  it('keeps version copy inputs in the request body', async () => {
    await versionApi.copyVersion('agent-1', 7, {
      versionNumber: 'v2',
      description: 'copy',
    });

    expect(requestMock.post).toHaveBeenCalledWith(
      '/api/agent/versions/copy',
      { versionNumber: 'v2', description: 'copy', copyFromVersionId: 7 },
      { params: { agentId: 'agent-1' } },
    );
  });
});
