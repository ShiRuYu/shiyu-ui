<script lang="ts" setup>
import { computed } from 'vue';

import { NButton, NInput, NPopconfirm, NSelect, NSpace, NTag } from 'naive-ui';

import { $t } from '#/locales';

interface VersionInfo {
  description: string;
  status: number;
  versionNumber: string;
}

const props = defineProps<{
  loading: boolean;
  readonly: boolean;
  selectedInfo: null | VersionInfo;
  statusLabel: (status: number) => string;
  versions: Array<{ label: string; value: number }>;
  /** Version number the backend reports as currently active. */
  currentVersion?: string;
  copyingDraft?: boolean;
}>();

defineEmits<{
  activate: [];
  archive: [];
  create: [];
  delete: [];
  publish: [];
  copyDraft: [];
}>();
const selectedVersionId = defineModel<null | number>('selectedVersionId', {
  required: true,
});
const showCreate = defineModel<boolean>('showCreate', { required: true });
const newVersionNumber = defineModel<string>('newVersionNumber', {
  required: true,
});
const newVersionDescription = defineModel<string>('newVersionDescription', {
  required: true,
});

const canManageSelected = computed(
  () => Boolean(selectedVersionId.value) && !props.readonly,
);
const isCurrentVersion = computed(
  () =>
    !!props.currentVersion &&
    props.selectedInfo?.versionNumber === props.currentVersion,
);
/** Deleting the currently active version would leave the Agent without an active version. */
const canDeleteSelected = computed(
  () => canManageSelected.value && !isCurrentVersion.value,
);
const deleteDisabledReason = computed(() =>
  isCurrentVersion.value
    ? '当前生效版本不可删除，请先激活其他版本'
    : '',
);
/** Only a published version can be archived; drafts are deleted instead. */
const canArchiveSelected = computed(
  () => canManageSelected.value && props.selectedInfo?.status === 1,
);
</script>

<template>
  <div class="space-y-3">
    <NSpace vertical>
      <label class="text-sm font-medium" for="agent-version-select">
        {{ $t('agent.adminEditSelectVersion') }}
      </label>
      <div class="flex flex-wrap gap-2">
        <NSelect
          id="agent-version-select"
          v-model:value="selectedVersionId"
          :disabled="versions.length === 0 || readonly"
          :loading="loading"
          :options="versions"
          class="min-w-0 flex-1"
          :placeholder="$t('agent.adminEditSelectVersionPlaceholder')"
        />
        <NButton
          v-if="!readonly"
          size="small"
          @click="showCreate = !showCreate"
        >
          {{ $t('agent.adminEditCreateVersion') }}
        </NButton>
      </div>
    </NSpace>

    <div v-if="showCreate" class="rounded border p-2">
      <NSpace vertical>
        <NInput
          v-model:value="newVersionNumber"
          :placeholder="$t('agent.adminEditVersionNumberPlaceholder')"
          size="small"
        />
        <NInput
          v-model:value="newVersionDescription"
          :maxlength="500"
          :rows="1"
          :placeholder="$t('agent.adminEditVersionDescPlaceholder')"
          size="small"
          type="textarea"
        />
        <NButton size="small" type="primary" @click="$emit('create')">
          {{ $t('agent.adminEditConfirmCreate') }}
        </NButton>
      </NSpace>
    </div>

    <div
      v-if="selectedInfo"
      class="rounded bg-gray-50 p-2 text-xs dark:bg-gray-800"
    >
      <div>
        {{ $t('agent.adminEditVersionPrefix') }}:
        {{ selectedInfo.versionNumber }}
        <NTag
          v-if="isCurrentVersion"
          :bordered="false"
          size="small"
          type="success"
        >
          当前生效版
        </NTag>
      </div>
      <div>
        {{ $t('agent.adminEditStatus') }}:
        <NTag :bordered="false" size="small">
          {{ statusLabel(selectedInfo.status) }}
        </NTag>
      </div>
      <div v-if="selectedInfo.description" class="mt-1">
        {{ $t('agent.description') }}: {{ selectedInfo.description }}
      </div>
    </div>

    <div v-if="canManageSelected" class="flex flex-wrap gap-2">
      <NButton
        v-if="selectedInfo?.status !== 0"
        size="small"
        :loading="copyingDraft"
        @click="$emit('copyDraft')"
      >
        复制为草稿
      </NButton>
      <NButton
        v-if="selectedInfo?.status !== 1"
        size="small"
        type="primary"
        @click="$emit('publish')"
      >
        {{ $t('agent.adminEditPublish') }}
      </NButton>
      <NButton
        v-if="selectedInfo?.status === 1"
        size="small"
        type="success"
        @click="$emit('activate')"
      >
        {{ $t('agent.adminEditActivate') }}
      </NButton>
      <NButton
        v-if="canArchiveSelected"
        size="small"
        @click="$emit('archive')"
      >
        {{ $t('agent.adminEditArchive') }}
      </NButton>
      <span
        v-else-if="selectedInfo?.status !== 1"
        class="text-xs text-gray-400"
      >
        仅已发布版本可归档，草稿请直接删除
      </span>
      <NPopconfirm @positive-click="$emit('delete')">
        <template #trigger>
          <NButton size="small" type="error" :disabled="!canDeleteSelected">
            {{ $t('agent.adminEditDeleteVersion') }}
          </NButton>
        </template>
        {{ $t('agent.adminEditConfirmDeleteVersion') }}
      </NPopconfirm>
      <span v-if="deleteDisabledReason" class="text-xs text-gray-400">
        {{ deleteDisabledReason }}
      </span>
    </div>
  </div>
</template>
