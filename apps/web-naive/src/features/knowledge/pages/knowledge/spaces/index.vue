<script setup lang="ts">
import type { DataTableColumns, FormInst, FormRules } from 'naive-ui';

import type { KnowledgeSpace } from '#/features/knowledge/api';
import type { SpaceMember } from '#/features/knowledge/api';

import { computed, h, onMounted, onUnmounted, reactive, ref } from 'vue';
import { useRoute } from 'vue-router';

import { Page } from '@vben/common-ui';

import {
  NButton,
  NCard,
  NDataTable,
  NForm,
  NFormItem,
  NInput,
  NInputNumber,
  NModal,
  NSelect,
  NTabPane,
  NTabs,
  useMessage,
} from 'naive-ui';
import { storeToRefs } from 'pinia';

import { useAccessStore } from '@vben/stores';

import { dialog } from '#/adapter/naive';
import {
  createSpace,
  getKnowledgeDomainLabel,
  getSpaces,
} from '#/features/knowledge/api';
import {
  deleteSpace,
  getSpaceMembers,
  replaceSpaceMembers,
  updateSpace,
} from '#/features/knowledge/api';
import type { SpacePayload, UpdateSpacePayload } from '#/features/knowledge/api';
import { usePagedList } from '#/features/knowledge/composables';
import KnowledgeEmptyState from '#/features/knowledge/ui/knowledge-empty-state.vue';
import KnowledgeStatusTag from '#/features/knowledge/ui/knowledge-status-tag.vue';
import { useKnowledgeStore } from '#/store';

const message = useMessage();
const route = useRoute();
const store = useKnowledgeStore();
const { activeSpaceId } = storeToRefs(store);
const accessStore = useAccessStore();
const canDeleteSpace = computed(() =>
  accessStore.accessCodes.includes('knowledge:delete'),
);
const keyword = ref('');
const rows = ref<KnowledgeSpace[]>([]);
const { clampPage, pagination, total } = usePagedList();
const loading = ref(false);
const show = ref(false);
const saving = ref(false);
const membersSaveFailed = ref(false);
const editing = ref<KnowledgeSpace>();
const formRef = ref<FormInst>();
const members = ref<SpaceMember[]>([]);
const membersLoaded = ref(false);
/** 打开编辑时加载到的成员快照（JSON），未变更时不全量替换。 */
const loadedMembersSnapshot = ref('');
const confirmCode = ref('');
let disposed = false;
let latestListRequest = 0;
let latestOpenRequest = 0;

const form = reactive({
  accessMode: 'PRIVATE',
  bindingMode: 'OPTIONAL',
  chunkOverlap: 100,
  chunkSize: 500,
  chunkStrategy: 'HEADING',
  code: '',
  description: '',
  domainCode: 'GENERAL',
  embeddingProfile: 'default',
  name: '',
  rerankProfile: 'default',
  reviewMode: 'OPTIONAL',
  status: 1,
});
const rules: FormRules = {
  code: [
    { required: true, message: '请输入空间编码', trigger: ['blur', 'input'] },
    {
      pattern: /^[A-Za-z][A-Za-z0-9_-]{1,31}$/,
      message: '以字母开头，仅支持字母、数字、下划线和短横线',
      trigger: ['blur', 'input'],
    },
  ],
  name: {
    required: true,
    message: '请输入空间名称',
    trigger: ['blur', 'input'],
  },
};
async function loadPage() {
  const requestId = ++latestListRequest;
  loading.value = true;
  try {
    const result = await getSpaces({
      pageNum: pagination.page,
      pageSize: pagination.pageSize,
      keyword: keyword.value.trim() || undefined,
    });
    if (disposed || requestId !== latestListRequest) return;
    rows.value = result.items;
    total.value = result.total;
    // 删到页末后不把用户停在空页上。
    if (clampPage()) {
      await loadPage();
      return;
    }
  } catch {
    if (!disposed && requestId === latestListRequest) {
      message.error('加载知识空间失败');
    }
  } finally {
    if (!disposed && requestId === latestListRequest) {
      loading.value = false;
    }
  }
}
function search() {
  pagination.page = 1;
  loadPage();
}

async function open(row?: KnowledgeSpace) {
  const requestId = ++latestOpenRequest;
  editing.value = row;
  Object.assign(
    form,
    row
      ? {
          accessMode: row.accessMode,
          bindingMode: row.bindingMode,
          chunkOverlap: row.chunkOverlap,
          chunkSize: row.chunkSize,
          chunkStrategy: row.chunkStrategy,
          code: row.code,
          description: row.description || '',
          domainCode: row.domainCode || 'GENERAL',
          embeddingProfile: row.embeddingProfile,
          name: row.name,
          rerankProfile: row.rerankProfile,
          reviewMode: row.reviewMode,
          status: row.status ?? 1,
        }
      : {
          accessMode: 'PRIVATE',
          bindingMode: 'OPTIONAL',
          chunkOverlap: 100,
          chunkSize: 500,
          chunkStrategy: 'HEADING',
          code: '',
          description: '',
          domainCode: 'GENERAL',
          embeddingProfile: 'default',
          name: '',
          rerankProfile: 'default',
          reviewMode: 'OPTIONAL',
          status: 1,
        },
  );
  members.value = [];
  membersLoaded.value = false;
  membersSaveFailed.value = false;
  show.value = true;
  if (!row) return;
  try {
    const result = await getSpaceMembers(row.id);
    if (disposed || requestId !== latestOpenRequest) return;
    members.value = result;
    loadedMembersSnapshot.value = JSON.stringify(result);
    membersLoaded.value = true;
  } catch {
    if (!disposed && requestId === latestOpenRequest) {
      message.error('加载空间成员失败');
    }
  }
}

/** 新建只发创建字段（后端 `CreateSpaceRequest` 没有 `status`）。 */
function toCreatePayload(formValue: typeof form): SpacePayload {
  const {
    accessMode,
    bindingMode,
    chunkOverlap,
    chunkSize,
    chunkStrategy,
    code,
    description,
    domainCode,
    embeddingProfile,
    name,
    rerankProfile,
    reviewMode,
  } = formValue;
  return {
    accessMode,
    bindingMode,
    chunkOverlap,
    chunkSize,
    chunkStrategy,
    code,
    description,
    domainCode,
    embeddingProfile,
    name,
    rerankProfile,
    reviewMode,
  };
}

/** 更新只发白名单字段：不发 `code`，补 `status`。 */
function toUpdatePayload(formValue: typeof form): UpdateSpacePayload {
  const {
    accessMode,
    bindingMode,
    chunkOverlap,
    chunkSize,
    chunkStrategy,
    description,
    domainCode,
    embeddingProfile,
    name,
    rerankProfile,
    reviewMode,
    status,
  } = formValue;
  return {
    accessMode,
    bindingMode,
    chunkOverlap,
    chunkSize,
    chunkStrategy,
    description,
    domainCode,
    embeddingProfile,
    name,
    rerankProfile,
    reviewMode,
    status,
  };
}

async function saveMembersOnly() {
  if (!editing.value) return;
  if (members.value.some((member) => member.principalId == null)) {
    message.warning('请填写全部成员的主体 ID（用户 ID 或角色 ID）');
    return;
  }
  saving.value = true;
  try {
    await replaceSpaceMembers(editing.value.id, members.value);
    if (disposed) return;
    loadedMembersSnapshot.value = JSON.stringify(members.value);
    membersSaveFailed.value = false;
    message.success('空间成员已保存');
    show.value = false;
    await Promise.all([store.loadSpaces(true), loadPage()]);
  } catch {
    if (!disposed) message.error('成员保存失败，请稍后重试');
  } finally {
    if (!disposed) saving.value = false;
  }
}

async function save() {
  if (editing.value && !membersLoaded.value) {
    message.warning('空间成员尚未加载成功，请重新打开编辑后重试');
    return;
  }
  // validate() 抛错时直接 return，不让校验异常走到保存流程。
  try {
    await formRef.value?.validate();
  } catch {
    return;
  }
  if (form.chunkOverlap >= form.chunkSize) {
    message.warning('分块重叠长度必须小于分块大小');
    return;
  }
  if (
    editing.value &&
    members.value.some((member) => member.principalId == null)
  ) {
    message.warning('请填写全部成员的主体 ID（用户 ID 或角色 ID）');
    return;
  }
  saving.value = true;
  try {
    const result = editing.value
      ? await updateSpace(editing.value.id, toUpdatePayload(form))
      : await createSpace(toCreatePayload(form));
    if (
      editing.value &&
      JSON.stringify(members.value) !== loadedMembersSnapshot.value
    ) {
      // 空间与成员是两步写：空间已更新、成员未保存时明确区分，
      // 不关闭弹窗，允许只重试成员。成员未变更时跳过全量替换：
      // 种子空间（如教育域 DEMO_EDU_MATH）可能没有成员行，空列表
      // 替换会被后端以“至少需要一个管理员”拒绝，原样保存不应报错。
      try {
        await replaceSpaceMembers(result.id, members.value);
      } catch {
        membersSaveFailed.value = true;
        message.warning('空间已更新，但成员未保存，请重试保存成员');
        return;
      }
    }
    if (disposed) return;
    membersSaveFailed.value = false;
    message.success(editing.value ? '空间已更新' : '空间已创建');
    show.value = false;
    await Promise.all([store.loadSpaces(true), loadPage()]);
    if (disposed) return;
    store.setActiveSpace(result.id);
  } catch {
    if (!disposed) {
      message.error(editing.value ? '更新知识空间失败' : '创建知识空间失败');
    }
  } finally {
    if (!disposed) saving.value = false;
  }
}

function requestRemove(row: KnowledgeSpace) {
  confirmCode.value = '';
  dialog.warning({
    title: `删除空间“${row.name}”`,
    content: () =>
      h('div', { class: 'space-y-3' }, [
        h(
          'p',
          '删除后，该空间下的知识点、文档、关系和索引数据都将不可用。此操作不可撤销。',
        ),
        h('p', ['请输入空间编码 ', h('b', row.code), ' 以确认：']),
        h(NInput, {
          placeholder: row.code,
          value: confirmCode.value,
          'onUpdate:value': (value: string) => (confirmCode.value = value),
        }),
      ]),
    negativeText: '取消',
    positiveText: '永久删除',
    onPositiveClick: async () => {
      if (confirmCode.value !== row.code) {
        message.error('空间编码不匹配');
        return false;
      }
      try {
        await deleteSpace(row.id);
        if (disposed) return;
        message.success('空间已删除');
        await Promise.all([store.loadSpaces(true), loadPage()]);
      } catch {
        if (!disposed) message.error('删除知识空间失败');
        return false;
      }
    },
  });
}

const columns: DataTableColumns<KnowledgeSpace> = [
  {
    key: 'name',
    minWidth: 220,
    title: '空间',
    render: (row) =>
      h('div', [
        h('div', { class: 'font-medium' }, row.name),
        h(
          'div',
          { class: 'mt-1 text-xs text-muted-foreground' },
          row.description || '暂无描述',
        ),
      ]),
  },
  { key: 'code', title: '编码', width: 160 },
  {
    key: 'domainCode',
    title: '业务域',
    width: 100,
    render: (row) => getKnowledgeDomainLabel(row.domainCode),
  },
  {
    key: 'accessMode',
    title: '访问范围',
    width: 110,
    render: (row) => h(KnowledgeStatusTag, { value: row.accessMode }),
  },
  {
    key: 'reviewMode',
    title: '审核策略',
    width: 110,
    render: (row) => h(KnowledgeStatusTag, { value: row.reviewMode }),
  },
  {
    key: 'index',
    title: '索引',
    width: 100,
    render: (row) => `v${row.activeIndexVersion}`,
  },
  {
    key: 'actions',
    title: '操作',
    width: 190,
    render: (row) =>
      h('div', { class: 'flex gap-2' }, [
        h(
          NButton,
          {
            size: 'small',
            type: row.id === activeSpaceId.value ? 'primary' : 'default',
            onClick: () => store.switchSpace(row.id),
          },
          {
            default: () =>
              row.id === activeSpaceId.value ? '当前空间' : '切换',
          },
        ),
        h(
          NButton,
          { size: 'small', onClick: () => open(row) },
          { default: () => '编辑' },
        ),
        canDeleteSpace.value &&
          h(
            NButton,
            { size: 'small', type: 'error', onClick: () => requestRemove(row) },
            { default: () => '删除' },
          ),
      ].filter(Boolean)),
  },
];

onMounted(async () => {
  try {
    await store.loadSpaces();
    if (disposed) return;
    // 知识中心“打开空间”带的 ?spaceId= 在此生效：切到指定空间。
    const querySpaceId = Number(route.query.spaceId);
    if (
      querySpaceId &&
      store.spaces.some((space) => space.id === querySpaceId)
    ) {
      await store.switchSpace(querySpaceId);
    }
    if (!disposed) await loadPage();
  } catch {
    if (!disposed) message.error('加载知识空间失败');
  }
});

onUnmounted(() => {
  disposed = true;
  latestListRequest += 1;
  latestOpenRequest += 1;
});
</script>

<template>
  <Page
    title="空间管理"
    description="配置知识、文档、权限和索引策略的隔离边界。"
  >
    <NCard :bordered="false">
      <div class="mb-4 flex flex-wrap justify-between gap-3">
        <NInput
          v-model:value="keyword"
          class="w-72"
          clearable
          placeholder="搜索空间名称或编码"
          @keyup.enter="search"
        />
        <NButton @click="search">查询</NButton>
        <NButton type="primary" @click="open()">新建空间</NButton>
      </div>
      <NDataTable
        v-if="rows.length || loading"
        remote
        :bordered="false"
        :columns="columns"
        :data="rows"
        :loading="loading"
        :pagination="{
          page: pagination.page,
          pageSize: pagination.pageSize,
          itemCount: total,
          showSizePicker: true,
          pageSizes: [10, 20, 50],
          onChange: (page: number) => {
            pagination.page = page;
            loadPage();
          },
          onUpdatePageSize: (size: number) => {
            pagination.pageSize = size;
            pagination.page = 1;
            loadPage();
          },
        }"
      />
      <KnowledgeEmptyState
        v-else
        :action-text="keyword ? undefined : '创建第一个空间'"
        :description="keyword ? '没有匹配的知识空间' : '还没有知识空间'"
        @action="open()"
      />
    </NCard>

    <NModal
      v-model:show="show"
      preset="card"
      :title="editing ? '编辑空间' : '新建空间'"
      style="width: min(720px, 94vw)"
    >
      <NTabs type="line">
        <NTabPane name="base" tab="基本信息">
          <NForm
            ref="formRef"
            :model="form"
            :rules="rules"
            label-placement="top"
          >
            <div class="grid gap-x-4 md:grid-cols-2">
              <NFormItem label="空间编码" path="code">
                <NInput
                  v-model:value="form.code"
                  :disabled="!!editing"
                  placeholder="例如 product_docs"
                />
              </NFormItem>
              <NFormItem label="空间名称" path="name">
                <NInput
                  v-model:value="form.name"
                  placeholder="便于团队识别的名称"
                />
              </NFormItem>
            </div>
            <NFormItem label="空间描述">
              <NInput
                v-model:value="form.description"
                type="textarea"
                :rows="3"
                placeholder="说明内容范围和使用对象"
              />
            </NFormItem>
            <div class="grid gap-x-4 md:grid-cols-2">
              <NFormItem label="访问范围">
                <NSelect
                  v-model:value="form.accessMode"
                  :options="[
                    { label: '仅授权成员', value: 'PRIVATE' },
                    { label: '租户内可见', value: 'TENANT' },
                  ]"
                />
              </NFormItem>
              <NFormItem label="业务域">
                <NSelect
                  v-model:value="form.domainCode"
                  :disabled="Boolean(editing)"
                  :options="[
                    { label: '通用', value: 'GENERAL' },
                    { label: '企业', value: 'ENTERPRISE' },
                    { label: '教育', value: 'EDUCATION' },
                  ]"
                />
              </NFormItem>
              <NFormItem label="审核策略">
                <NSelect
                  v-model:value="form.reviewMode"
                  :options="[
                    { label: '可选审核', value: 'OPTIONAL' },
                    { label: '必须审核', value: 'REQUIRED' },
                    { label: '直接发布', value: 'DIRECT' },
                  ]"
                />
              </NFormItem>
              <NFormItem label="空间状态">
                <NSelect
                  v-model:value="form.status"
                  :options="[
                    { label: '启用', value: 1 },
                    { label: '停用', value: 0 },
                  ]"
                />
              </NFormItem>
              <NFormItem label="文档知识点关联">
                <NSelect
                  v-model:value="form.bindingMode"
                  :options="[
                    { label: '可选关联', value: 'OPTIONAL' },
                    { label: '发布前必须关联', value: 'REQUIRED' },
                  ]"
                />
              </NFormItem>
            </div>
          </NForm>
        </NTabPane>
        <NTabPane name="content" tab="内容策略">
          <div class="grid gap-x-4 md:grid-cols-2">
            <NFormItem label="分块大小">
              <NInputNumber
                v-model:value="form.chunkSize"
                :min="100"
                :max="4000"
                class="w-full"
              />
            </NFormItem>
            <NFormItem label="重叠长度">
              <NInputNumber
                v-model:value="form.chunkOverlap"
                :min="0"
                :max="1000"
                class="w-full"
              />
            </NFormItem>
            <NFormItem label="分段策略">
              <NSelect
                v-model:value="form.chunkStrategy"
                :options="[
                  { label: '按标题和段落', value: 'HEADING' },
                  { label: '按固定长度', value: 'FIXED' },
                ]"
              />
            </NFormItem>
            <NFormItem label="Embedding 模型档案">
              <NInput
                v-model:value="form.embeddingProfile"
                placeholder="例如 default 或本地模型档案名"
              />
            </NFormItem>
            <NFormItem label="重排模型档案">
              <NInput
                v-model:value="form.rerankProfile"
                placeholder="例如 default 或本地模型档案名"
              />
            </NFormItem>
          </div>
          <div class="rounded-lg bg-muted p-4 text-sm text-muted-foreground">
            较大的分块保留更多上下文，较小的分块更利于精确召回。重叠长度必须小于分块大小。
          </div>
        </NTabPane>
        <NTabPane name="members" tab="成员权限" :disabled="!editing">
          <div class="space-y-3">
            <div
              v-for="(member, index) in members"
              :key="index"
              class="flex gap-3"
            >
              <NSelect
                v-model:value="member.principalType"
                class="w-28"
                :options="[
                  { label: '用户', value: 'USER' },
                  { label: '角色', value: 'ROLE' },
                ]"
              />
              <NInputNumber
                v-model:value="member.principalId"
                :min="1"
                class="flex-1"
                :placeholder="
                  member.principalType === 'ROLE'
                    ? '角色 ID（必填）'
                    : '用户 ID（必填）'
                "
              />
              <NSelect
                v-model:value="member.spaceRole"
                class="w-40"
                :options="[
                  { label: '管理员', value: 'ADMIN' },
                  { label: '编辑者', value: 'EDITOR' },
                  { label: '审核者', value: 'REVIEWER' },
                  { label: '查看者', value: 'VIEWER' },
                ]"
              />
              <NButton type="error" @click="members.splice(index, 1)">
                移除
              </NButton>
            </div>
            <NButton
              dashed
              block
              @click="
                members.push({
                  principalType: 'USER',
                  principalId: undefined,
                  spaceRole: 'VIEWER',
                })
              "
            >
              添加成员
            </NButton>
            <div class="text-xs text-muted-foreground">
              成员主体 ID 不再默认填 1：请填写真实的用户 ID 或角色 ID
              （留空无法保存；用户 / 角色选择器尚未接后端用户与角色列表）。
            </div>
          </div>
        </NTabPane>
      </NTabs>
      <template #footer>
        <div class="flex justify-end gap-2">
          <NButton @click="show = false">取消</NButton>
          <NButton
            v-if="membersSaveFailed"
            type="warning"
            :loading="saving"
            @click="saveMembersOnly"
          >
            重试保存成员
          </NButton>
          <NButton
            type="primary"
            :loading="saving"
            :disabled="!!editing && !membersLoaded"
            @click="save"
          >
            保存
          </NButton>
        </div>
      </template>
    </NModal>
  </Page>
</template>
