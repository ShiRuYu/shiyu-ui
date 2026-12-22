<script setup lang="ts">
import type { CheckboxRootEmits, CheckboxRootProps } from 'reka-ui';

import { computed, useId } from 'vue';

import { useForwardPropsEmits } from 'reka-ui';

import { Checkbox } from '../../ui/checkbox';

const props = defineProps<CheckboxRootProps & { checked?: boolean; indeterminate?: boolean }>();

const emits = defineEmits<CheckboxRootEmits & { 'update:checked': [value: boolean] }>();

const model = defineModel<boolean>();
const checked = computed<boolean>({
  get: () => props.checked ?? model.value ?? false,
  set: (v) => { model.value = v; emits('update:checked', v); },
});

const forwarded = useForwardPropsEmits(props, emits);

const id = useId();
</script>

<template>
  <div class="flex items-center">
    <Checkbox v-bind="forwarded" :id="id" v-model="checked" />
    <label :for="id" class="ml-2 cursor-pointer text-sm"> <slot></slot> </label>
  </div>
</template>
