<script lang="ts" setup>
import { NButton, NInput, NModal } from 'naive-ui';

import { message } from '#/adapter/naive';

/**
 * 一次性明文密码展示弹窗（P0-5 重置密码 / P0-6 新建用户留空密码）。
 * 后端只在本次响应里返回明文，关闭后无法再次查看，必须立即复制保存。
 */
const props = defineProps<{
  /** 弹窗标题 */
  title?: string;
  /** 一次性明文密码 */
  password: string;
  /** 弹窗可见性（v-model:visible） */
  visible: boolean;
  /** 关联用户名，仅作展示 */
  username?: string;
}>();

const emit = defineEmits(['update:visible']);

function close() {
  emit('update:visible', false);
}

async function copyPassword() {
  try {
    await navigator.clipboard.writeText(props.password);
    message.success('已复制到剪贴板');
  } catch {
    message.warning('复制失败，请手动选择复制');
  }
}
</script>

<template>
  <NModal
    :show="visible"
    preset="dialog"
    :title="title ?? '一次性密码'"
    :mask-closable="false"
    @update:show="(value: boolean) => emit('update:visible', value)"
  >
    <div class="space-y-3">
      <p>
        <span v-if="username">用户 {{ username }} 的</span>一次性密码如下，
        请立即复制并妥善保存，关闭后无法再次查看。
      </p>
      <NInput :value="password" readonly type="text">
        <template #suffix>
          <NButton size="small" type="primary" @click="copyPassword">
            复制
          </NButton>
        </template>
      </NInput>
    </div>
    <template #action>
      <NButton type="primary" @click="close">我已保存，关闭</NButton>
    </template>
  </NModal>
</template>
