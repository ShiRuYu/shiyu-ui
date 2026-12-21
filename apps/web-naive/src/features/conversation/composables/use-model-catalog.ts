import { ref } from 'vue';

import { getModelOptions } from '#/features/conversation';
import { getPlatformOptions } from '#/features/model';

/** Owns the platform/model catalog selectors of the chat workspace. */
export function useModelCatalog() {
  const platformOptions = ref<
    Array<{ code: string; isDefault?: string; label: string; value: number }>
  >([]);
  const modelOptions = ref<
    Array<{ isDefault?: string; label: string; value: string }>
  >([]);
  const selectedPlatformId = ref<number>();
  const selectedModel = ref<string>();
  const loadingPlatforms = ref(false);
  const loadingModels = ref(false);
  const catalogError = ref(false);
  let disposed = false;
  let latestPlatformRequest = 0;
  let latestModelRequest = 0;
  let platformLoadCount = 0;

  function markDisposed() {
    disposed = true;
    latestPlatformRequest += 1;
    latestModelRequest += 1;
  }

  async function loadModels(platformId: number, preferredModel?: string) {
    const requestId = ++latestModelRequest;
    loadingModels.value = true;
    selectedModel.value = undefined;
    modelOptions.value = [];
    try {
      const models = await getModelOptions(platformId);
      if (disposed || requestId !== latestModelRequest) return;
      modelOptions.value = (models ?? [])
        .filter((item) => item.value)
        .map((item) => ({
          isDefault: item.isDefault,
          label: item.name || item.value || '',
          value: item.value || '',
        }));
      selectedModel.value =
        modelOptions.value.find((item) => item.value === preferredModel)
          ?.value ??
        modelOptions.value.find((item) => item.isDefault === 'Y')?.value ??
        modelOptions.value[0]?.value;
    } catch {
      if (disposed || requestId !== latestModelRequest) return;
      catalogError.value = true;
    } finally {
      if (!disposed && requestId === latestModelRequest)
        loadingModels.value = false;
    }
  }

  async function loadPlatforms() {
    const requestId = ++latestPlatformRequest;
    // A plain boolean + request-id guard can stick at true: invalidating an
    // in-flight load (e.g. from a platform change) used to skip the finally
    // cleanup. Count overlapping loads instead and always decrement.
    platformLoadCount += 1;
    loadingPlatforms.value = true;
    catalogError.value = false;
    try {
      const platforms = await getPlatformOptions();
      if (disposed || requestId !== latestPlatformRequest) return;
      platformOptions.value = (platforms ?? []).map((item) => ({
        code: item.code,
        isDefault: item.isDefault,
        label: item.name,
        value: item.id,
      }));
      selectedPlatformId.value =
        platformOptions.value.find((item) => item.isDefault === 'Y')?.value ??
        platformOptions.value[0]?.value;
      if (selectedPlatformId.value) {
        await loadModels(selectedPlatformId.value);
      }
    } catch {
      if (disposed || requestId !== latestPlatformRequest) return;
      catalogError.value = true;
    } finally {
      platformLoadCount = Math.max(0, platformLoadCount - 1);
      if (platformLoadCount === 0) loadingPlatforms.value = false;
    }
  }

  async function onPlatformChange(platformId: number) {
    // Invalidate an in-flight platform load so it cannot overwrite this
    // choice when it resolves. The load counter (not a request-id guard)
    // owns the loading flag, so invalidating can no longer stick it at true.
    latestPlatformRequest += 1;
    catalogError.value = false;
    await loadModels(platformId);
  }

  /** Clears the selection so a newly opened conversation never inherits the last one. */
  function resetCatalog() {
    selectedPlatformId.value = undefined;
    selectedModel.value = undefined;
    modelOptions.value = [];
  }

  /** Applies a conversation's saved platform/model; clears when it has none. */
  async function applyConversationModel(platformCode?: string, model?: string) {
    const selectedPlatform = platformOptions.value.find(
      (item) => item.code === platformCode,
    );
    if (!selectedPlatform) return;
    selectedPlatformId.value = selectedPlatform.value;
    await loadModels(selectedPlatform.value, model);
  }

  function platformCodeOf(platformId?: number) {
    return platformOptions.value.find((item) => item.value === platformId)
      ?.code;
  }

  return {
    applyConversationModel,
    catalogError,
    loadModels,
    loadPlatforms,
    loadingModels,
    loadingPlatforms,
    markDisposed,
    modelOptions,
    onPlatformChange,
    platformCodeOf,
    platformOptions,
    resetCatalog,
    selectedModel,
    selectedPlatformId,
  };
}
