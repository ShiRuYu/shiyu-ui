<script lang="ts" setup>
import type { DataTableColumns, UploadFileInfo } from 'naive-ui';

import type { FileStorageConfig, StoredFile } from '#/features/iam';

import { computed, h, onMounted, onUnmounted, ref } from 'vue';

import { Page } from '@vben/common-ui';
import { useAccessStore } from '@vben/stores';

import {
  NAlert,
  NButton,
  NCard,
  NDataTable,
  NIcon,
  NPopconfirm,
  NProgress,
  NSpace,
  NTag,
  NUpload,
  NUploadDragger,
} from 'naive-ui';

import { message } from '#/adapter/naive';
import {
  FILE_UPLOAD_ACCEPT,
  FILE_UPLOAD_ALLOWED_EXTENSIONS,
  FILE_UPLOAD_MAX_SIZE_MB,
  deleteFile,
  downloadFile,
  getFileList,
  getFileStorageConfig,
  uploadFile,
} from '#/features/iam';
import { $t } from '#/locales';

const files = ref<StoredFile[]>([]);
const storageConfig = ref<FileStorageConfig>();
const loading = ref(false);
const loadError = ref(false);
let disposed = false;
let latestLoadRequest = 0;

/**
 * 文件页按后端 FileController 四码分别控制（P1-13）：
 * file:list（查看/加载列表）、file:upload（上传区）、
 * file:download（下载按钮）、file:delete（删除按钮）。
 */
const accessStore = useAccessStore();
const can = (code: string) => accessStore.accessCodes.includes(code);
const canList = computed(() => can('file:list'));
const canUpload = computed(() => can('file:upload'));
const canDownload = computed(() => can('file:download'));
const canDelete = computed(() => can('file:delete'));

const storageLabels: Record<string, string> = {
  'aliyun-oss': 'Alibaba Cloud OSS',
  local: $t('page.file.localStorage'),
  minio: 'MinIO',
  s3: 'Amazon S3',
  'tencent-cos': 'Tencent Cloud COS',
};

async function loadData() {
  const requestId = ++latestLoadRequest;
  loading.value = true;
  loadError.value = false;
  try {
    const [config, list] = await Promise.all([
      getFileStorageConfig(),
      getFileList(),
    ]);
    if (disposed || requestId !== latestLoadRequest) return;
    storageConfig.value = config;
    files.value = Array.isArray(list) ? list : [];
  } catch {
    if (disposed || requestId !== latestLoadRequest) return;
    loadError.value = true;
  } finally {
    if (!disposed && requestId === latestLoadRequest) loading.value = false;
  }
}

interface UploadTask {
  id: number;
  name: string;
  percent: number;
  status: 'uploading' | 'done' | 'error';
  message?: string;
}

const uploadTasks = ref<UploadTask[]>([]);
const uploadQueue: File[] = [];
let uploadTaskId = 0;
let uploadRunning = false;

/** 串行上传：多文件排队逐个上传，每个文件维护独立进度（P2-10） */
async function processUploadQueue() {
  if (uploadRunning) return;
  uploadRunning = true;
  while (uploadQueue.length > 0) {
    const next = uploadQueue.shift();
    if (!next) break;
    const task: UploadTask = {
      id: ++uploadTaskId,
      name: next.name,
      percent: 0,
      status: 'uploading',
    };
    uploadTasks.value = [...uploadTasks.value, task];
    try {
      const stored = await uploadFile({
        file: next,
        onProgress: ({ percent }) => {
          if (disposed) return;
          task.percent = percent;
        },
      });
      if (disposed) return;
      task.percent = 100;
      task.status = 'done';
      files.value.unshift(stored);
      message.success($t('page.file.uploadSuccess'));
    } catch (error) {
      if (disposed) return;
      task.status = 'error';
      task.message =
        error instanceof Error ? error.message : '上传失败，请稍后重试';
      // 上传失败由全局错误拦截器统一弹错，这里只在任务行上记状态，不重复弹错。
    }
  }
  uploadRunning = false;
}

function handleUpload({ file }: { file: UploadFileInfo }) {
  const rawFile = file.file;
  if (!rawFile) return false;

  // 前端先校验：后缀白名单与单文件上限与后端扫描器一致，被拒时直接提示，
  // 不发请求；后端仍会二次校验。
  const ext = rawFile.name.split('.').pop()?.toLowerCase() ?? '';
  if (
    !(FILE_UPLOAD_ALLOWED_EXTENSIONS as readonly string[]).includes(ext)
  ) {
    message.error(
      `不支持的文件类型，仅支持：${FILE_UPLOAD_ALLOWED_EXTENSIONS.join('、')}`,
    );
    return false;
  }
  if (rawFile.size > FILE_UPLOAD_MAX_SIZE_MB * 1024 * 1024) {
    message.error(`单个文件不能超过 ${FILE_UPLOAD_MAX_SIZE_MB} MB`);
    return false;
  }
  uploadQueue.push(rawFile);
  void processUploadQueue();
  return false;
}

const deletingKeys = ref<Set<string>>(new Set());

async function handleDelete(file: StoredFile) {
  if (deletingKeys.value.has(file.key)) return;
  deletingKeys.value = new Set(deletingKeys.value).add(file.key);
  try {
    await deleteFile(file.key);
    if (disposed) return;
    files.value = files.value.filter((item) => item.key !== file.key);
    message.success($t('page.file.deleteSuccess'));
  } catch {
    // 请求失败由全局错误拦截器统一弹错，不在这里重复弹两遍。
  } finally {
    const next = new Set(deletingKeys.value);
    next.delete(file.key);
    deletingKeys.value = next;
  }
}

async function handleDownload(file: StoredFile) {
  try {
    await downloadFile(file);
  } catch {
    // 请求失败由全局错误拦截器统一弹错，不在这里重复弹两遍。
  }
}

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1_048_576) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1_073_741_824) {
    return `${(bytes / 1_048_576).toFixed(1)} MB`;
  }
  return `${(bytes / 1_073_741_824).toFixed(1)} GB`;
}

const columns = computed<DataTableColumns<StoredFile>>(() => [
  { key: 'name', title: () => $t('page.file.fileName') },
  {
    key: 'size',
    render: (row) => formatSize(row.size),
    title: () => $t('page.file.size'),
    width: 120,
  },
  {
    key: 'storageType',
    render: (row) =>
      h(
        NTag,
        {
          size: 'small',
          type: row.storageType === 'local' ? 'success' : 'info',
        },
        { default: () => storageLabels[row.storageType] ?? row.storageType },
      ),
    title: () => $t('page.file.storageType'),
    width: 180,
  },
  {
    key: 'lastModified',
    render: (row) => new Date(row.lastModified).toLocaleString(),
    title: () => $t('page.file.uploadTime'),
    width: 190,
  },
  {
    key: 'actions',
    render: (row) =>
      h(
        NSpace,
        {},
        {
          default: () => [
            ...(canDownload.value
              ? [
                  h(
                    NButton,
                    {
                      size: 'small',
                      type: 'primary',
                      onClick: () => handleDownload(row),
                    },
                    { default: () => $t('page.file.download') },
                  ),
                ]
              : []),
            ...(canDelete.value
              ? [
                  h(
                    NPopconfirm,
                    { onPositiveClick: () => handleDelete(row) },
                    {
                      default: () => $t('page.file.deleteConfirm'),
                      trigger: () =>
                        h(
                          NButton,
                          {
                            disabled: deletingKeys.value.has(row.key),
                            loading: deletingKeys.value.has(row.key),
                            size: 'small',
                            type: 'error',
                          },
                          { default: () => $t('common.delete') },
                        ),
                    },
                  ),
                ]
              : []),
          ],
        },
      ),
    title: () => $t('page.file.actions'),
    width: 180,
  },
]);

onMounted(() => {
  // 无 file:list 不加载列表（P1-13）。
  if (canList.value) void loadData();
});

onUnmounted(() => {
  disposed = true;
  latestLoadRequest += 1;
});
</script>

<template>
  <Page :title="$t('page.file.title')">
    <NCard>
      <NAlert v-if="!canList" type="warning">
        无文件查看权限（file:list），请联系管理员。
      </NAlert>
      <template v-else>
        <NAlert class="mb-4" type="info">
          <div class="flex flex-wrap items-center gap-2">
            <span>{{ $t('page.file.currentStorage') }}</span>
            <NTag type="success">
              {{
                storageLabels[storageConfig?.currentType ?? 'local'] ??
                storageConfig?.currentType
              }}
            </NTag>
            <span class="text-muted-foreground">
              {{ $t('page.file.storageConfiguredByServer') }}
            </span>
          </div>
        </NAlert>
        <NAlert v-if="loadError" class="mb-4" type="warning">
          <div class="flex items-center gap-2">
            <span>文件列表加载失败。</span>
            <NButton size="small" @click="loadData">重试</NButton>
          </div>
        </NAlert>

        <NUpload
          v-if="canUpload"
          :accept="FILE_UPLOAD_ACCEPT"
          :default-upload="false"
          :multiple="true"
          @before-upload="handleUpload"
        >
          <NUploadDragger>
            <div class="flex flex-col items-center py-8">
              <NIcon size="48" color="#18a058">
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                >
                  <path
                    d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"
                  />
                  <polyline points="14 2 14 8 20 8" />
                  <line x1="12" y1="18" x2="12" y2="12" />
                  <line x1="9" y1="15" x2="15" y2="15" />
                </svg>
              </NIcon>
              <p class="mt-2 text-base">{{ $t('page.file.uploadHint') }}</p>
              <p class="text-muted-foreground mt-1 text-sm">
                {{ $t('page.file.uploadDescription') }}
              </p>
              <p class="text-muted-foreground mt-1 text-sm">
                支持 pdf、docx、md、txt、png、jpg、gif、webp 等格式，单个文件不超过
                {{ FILE_UPLOAD_MAX_SIZE_MB }} MB；多文件将依次上传。
              </p>
            </div>
          </NUploadDragger>
        </NUpload>

        <div v-if="uploadTasks.length > 0" class="mt-4 space-y-2">
          <div v-for="task in uploadTasks" :key="task.id">
            <div class="flex items-center justify-between text-sm">
              <span>{{ task.name }}</span>
              <span v-if="task.status === 'done'" class="text-green-600">
                已完成
              </span>
              <span v-else-if="task.status === 'error'" class="text-red-500">
                {{ task.message ?? '上传失败' }}
              </span>
              <span v-else>{{ task.percent }}%</span>
            </div>
            <NProgress
              :percentage="task.percent"
              :status="task.status === 'error' ? 'error' : undefined"
              :processing="task.status === 'uploading'"
              indicator-placement="inside"
            />
          </div>
        </div>

        <div class="mt-4 flex justify-end">
          <NButton :loading="loading" @click="loadData">
            {{ $t('common.refresh') }}
          </NButton>
        </div>

        <NDataTable
          class="mt-3"
          :columns="columns"
          :data="files"
          :loading="loading"
          :pagination="{ pageSize: 10 }"
          :row-key="(row: StoredFile) => row.key"
          striped
        />
      </template>
    </NCard>
  </Page>
</template>
