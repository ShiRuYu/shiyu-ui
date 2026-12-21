<script lang="ts" setup>
import type { AgentApi, AgentStreamMeta, ToolApproval } from '#/features/agent/api';

import { computed, onBeforeUnmount, ref } from 'vue';

import { useVbenModal } from '@vben/common-ui';

import { NButton, NInput, NRadio, NRadioGroup, NSpace, NSpin, NTag } from 'naive-ui';

import {
  cancelExecution,
  executeAgent,
  executeAgentStream,
  listRunApprovals,
} from '#/features/agent/api';
import { $t } from '#/locales';

/** Max streamed text kept on screen; beyond this the tail is dropped with a notice. */
const MAX_STREAM_CHARS = 100_000;
/** Re-render the streamed output at most this often while chunks arrive. */
const STREAM_FLUSH_MS = 120;

const agentData = ref<AgentApi.AgentDefinition>();
const streamMode = ref(false);
const prompt = ref('');
const response = ref('');
const loading = ref(false);
const executionId = ref('');
const runtimeRunId = ref('');
const approvals = ref<ToolApproval[]>([]);
const approvalsError = ref('');
const streamTruncated = ref(false);
let controller: AbortController | undefined;
let streamChunks: string[] = [];
let streamChars = 0;
let streamFlushTimer: ReturnType<typeof setTimeout> | undefined;

const runId = computed(() => runtimeRunId.value || executionId.value);

/** Extract a readable message; never render `[object Object]`. */
function errorMessage(error: any): string {
  const candidates = [
    error?.response?.data?.message,
    error?.response?.data?.error,
    typeof error?.message === 'string' ? error.message : undefined,
    error?.message?.message,
  ];
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate && candidate !== '[object Object]') {
      return candidate;
    }
  }
  return '操作失败，请稍后重试';
}

function flushStream() {
  streamFlushTimer = undefined;
  response.value = streamChunks.join('');
}

function pushChunk(text: string) {
  if (!text) return;
  const room = MAX_STREAM_CHARS - streamChars;
  if (room <= 0) {
    streamTruncated.value = true;
    return;
  }
  const kept = text.slice(0, room);
  streamChunks.push(kept);
  streamChars += kept.length;
  if (text.length > room) streamTruncated.value = true;
  if (streamFlushTimer === undefined) {
    streamFlushTimer = setTimeout(flushStream, STREAM_FLUSH_MS);
  }
}

function resetStream() {
  if (streamFlushTimer !== undefined) {
    clearTimeout(streamFlushTimer);
    streamFlushTimer = undefined;
  }
  streamChunks = [];
  streamChars = 0;
  streamTruncated.value = false;
}

function leaveCurrentChat() {
  const previous = controller;
  controller = undefined;
  previous?.abort();
  loading.value = false;
}

const [Modal, modalApi] = useVbenModal<AgentApi.AgentDefinition>({
  async onOpenChange(isOpen) {
    leaveCurrentChat();
    if (isOpen) {
      const data = modalApi.getData();
      agentData.value = data;
      prompt.value = '';
      response.value = '';
      executionId.value = '';
      runtimeRunId.value = '';
      approvals.value = [];
      approvalsError.value = '';
      resetStream();
    }
  },
});

function applyMeta(meta: AgentStreamMeta) {
  if (meta.executionId) executionId.value = meta.executionId;
  if (meta.runtimeRunId) runtimeRunId.value = meta.runtimeRunId;
}

async function loadApprovals() {
  const id = runtimeRunId.value;
  if (!id) return;
  try {
    approvalsError.value = '';
    approvals.value = (await listRunApprovals(id)) ?? [];
  } catch {
    approvalsError.value = '审批状态加载失败，请稍后重试';
  }
}

async function onSend() {
  if (loading.value || !prompt.value.trim() || !agentData.value) return;
  const agentId = agentData.value.agentId;
  const requestController = new AbortController();
  controller = requestController;
  loading.value = true;
  response.value = '';
  executionId.value = '';
  runtimeRunId.value = '';
  approvals.value = [];
  approvalsError.value = '';
  resetStream();
  try {
    // Backend Intent/LLM nodes read FieldKey.QUERY ("query"); "input" only
    // belongs to TRANSFORM nodes and is never aliased.
    const requestData = { query: prompt.value };

    if (streamMode.value) {
      const result = await executeAgentStream(
        agentId,
        requestData,
        (text) => {
          if (
            controller === requestController &&
            !requestController.signal.aborted
          ) {
            pushChunk(text);
          }
        },
        {
          signal: requestController.signal,
          onMeta: applyMeta,
        },
      );
      if (result) applyMeta(result);
      flushStream();
      await loadApprovals();
    } else {
      const data = await executeAgent(agentId, requestData, {
        signal: requestController.signal,
      });
      if (
        controller === requestController &&
        !requestController.signal.aborted
      ) {
        if (typeof data?.executionId === 'string') {
          executionId.value = data.executionId;
        }
        if (typeof data?.runtimeRunId === 'string') {
          runtimeRunId.value = data.runtimeRunId;
        }
        response.value =
          typeof data?.output === 'string'
            ? data.output
            : (data?.output ?? JSON.stringify(data, null, 2));
        await loadApprovals();
      }
    }
  } catch (error: any) {
    const cancelled =
      requestController.signal.aborted ||
      error?.name === 'AbortError' ||
      error?.code === 'ERR_CANCELED';
    if (controller !== requestController) return;
    if (!cancelled) {
      flushStream();
      response.value = $t('agent.chatConfigError', {
        message: errorMessage(error),
      });
    } else if (!response.value) {
      response.value = $t('agent.chatStopped');
    }
  } finally {
    if (controller === requestController) {
      loading.value = false;
      controller = undefined;
    }
  }
}

async function stopGeneration() {
  // Cancel server-side first so the run does not keep executing (and being
  // billed) after the local stream is aborted; then abort locally.
  const id = executionId.value;
  if (id) {
    try {
      await cancelExecution(id);
    } catch {
      // Local abort still releases the UI when server cancellation fails.
    }
  }
  controller?.abort();
}

onBeforeUnmount(() => {
  resetStream();
  controller?.abort();
});
</script>

<template>
  <Modal
    :title="`${$t('agent.chat')} - ${agentData?.name || ''}`"
    class="w-[94vw] max-w-[800px]"
  >
    <div class="mx-4">
      <NSpace vertical :size="16">
        <div class="flex items-center gap-3">
          <NRadioGroup v-model:value="streamMode" size="small">
            <NRadio :value="false">{{ $t('agent.chatConfigSync') }}</NRadio>
            <NRadio :value="true">{{ $t('agent.chatConfigStream') }}</NRadio>
          </NRadioGroup>
        </div>
        <NInput
          v-model:value="prompt"
          :autosize="{ minRows: 3, maxRows: 8 }"
          :disabled="loading"
          :placeholder="$t('agent.promptPlaceholder')"
          type="textarea"
          @keydown.enter.exact.prevent="onSend"
        />
        <NSpace>
          <NButton v-if="!loading" type="primary" @click="onSend">
            {{ $t('agent.send') }}
          </NButton>
          <NButton v-else type="warning" @click="stopGeneration">
            {{ $t('agent.chatStop') }}
          </NButton>
        </NSpace>
        <NSpin v-if="loading" />
        <div v-if="runId" class="text-xs text-gray-500">
          执行 ID：{{ executionId || '—' }}
          <span v-if="runtimeRunId"> · 运行 ID：{{ runtimeRunId }}</span>
        </div>
        <div v-if="approvals.length" class="space-y-1">
          <div
            v-for="approval in approvals"
            :key="approval.id"
            class="flex items-center gap-2 text-xs"
          >
            <span>工具审批：{{ approval.toolName }}</span>
            <NTag :bordered="false" size="small">
              {{ approval.status }}
            </NTag>
            <span v-if="approval.expiresAt" class="text-gray-500">
              过期时间：{{ approval.expiresAt }}
            </span>
          </div>
        </div>
        <div v-if="approvalsError" class="text-xs text-red-500">
          {{ approvalsError }}
          <NButton text type="primary" size="tiny" @click="loadApprovals">
            重试
          </NButton>
        </div>
        <div
          v-if="response"
          class="bg-muted mt-4 max-h-[400px] overflow-auto rounded-md p-4"
          aria-live="polite"
          role="status"
        >
          <pre class="whitespace-pre-wrap font-mono text-sm">{{
            response
          }}</pre>
          <div v-if="streamTruncated" class="mt-2 text-xs text-amber-600">
            内容过长，已截断显示（仅保留前 {{ MAX_STREAM_CHARS }} 字）
          </div>
        </div>
      </NSpace>
    </div>
  </Modal>
</template>
