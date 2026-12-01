<script lang="ts" setup>
import type { EducationChapterApi } from '#/features/education/api';

import { computed, ref } from 'vue';

import { useVbenModal } from '@vben/common-ui';

import { NButton } from 'naive-ui';

import { useVbenForm } from '#/adapter/form';
import { message } from '#/adapter/naive';
import {
  createChapter,
  getChapterKnowledgeIds,
  replaceChapterKnowledgeIds,
  updateChapter,
} from '#/features/education/api';
import { getApiErrorMessage } from '#/features/education/model';
import { $t } from '#/locales';

import { useSchema } from '../data';
const emit = defineEmits(['success']);
const formData = ref<EducationChapterApi.Chapter>();
/**
 * 知识点绑定是否加载成功。加载失败时保存跳过 replace 调用，
 * 避免一次网络抖动把已有绑定清空。
 */
const knowledgeLoadFailed = ref(false);
const getTitle = computed(() => {
  return formData.value?.id
    ? $t('ui.actionTitle.edit', [$t('education.chapter.name')])
    : $t('ui.actionTitle.create', [$t('education.chapter.name')]);
});
const [Form, formApi] = useVbenForm({
  layout: 'vertical',
  schema: useSchema(),
  showDefaultActions: false,
});
const [Modal, modalApi] = useVbenModal<EducationChapterApi.Chapter>({
  async onConfirm() {
    const r = await formApi.validate();
    if (r.valid) {
      modalApi.lock();
      const data = await formApi.getValues();
      const kIds = data.knowledgeIds || [];
      const command: Omit<
        EducationChapterApi.Chapter,
        'children' | 'id'
      > = {
        chapterOrder: data.chapterOrder,
        name: data.name,
        parentId: data.parentId,
        textbookId: data.textbookId,
      };
      try {
        if (formData.value?.id) {
          await updateChapter(formData.value.id, command);
          if (!knowledgeLoadFailed.value) {
            await replaceChapterKnowledgeIds(formData.value.id, kIds);
          }
        } else {
          const result = await createChapter(command);
          if (result?.id) {
            await replaceChapterKnowledgeIds(result.id, kIds);
          }
        }
        message.success($t('ui.actionMessage.operationSuccess'));
        modalApi.close();
        emit('success');
      } catch (error) {
        console.error(error);
        message.error(getApiErrorMessage(error, '保存失败，请重试'));
      } finally {
        modalApi.lock(false);
      }
    }
  },
  onOpenChange(isOpen) {
    if (isOpen) {
      const data = modalApi.getData();
      formApi.reset();
      formData.value = data?.id ? data : undefined;
      knowledgeLoadFailed.value = false;
      if (data?.id) {
        formApi.setValues(data);
        getChapterKnowledgeIds(data.id)
          .then((knowledgeIds) => {
            formApi.setValues({ knowledgeIds });
          })
          .catch((error) => {
            console.error(error);
            knowledgeLoadFailed.value = true;
            message.error('知识点未加载完成，保存时将保留原有绑定');
          });
      }
    }
  },
});
</script>
<template>
  <Modal :title="getTitle" class="w-[92vw] max-w-[640px]">
    <Form class="mx-4" />
    <template #prepend-footer>
      <div class="flex-auto">
        <NButton type="error" @click="formApi.reset()">
          {{ $t('common.reset') }}
        </NButton>
      </div>
    </template>
  </Modal>
</template>
