import { ref } from 'vue';

/**
 * 防竞态请求守卫：替代各页手写的 `disposed` + `latestXxxRequest` 样板。
 * `nextRequest()` 取一个请求序号；响应回来时用 `isCurrent(id)` 判断
 * 是否仍是最新请求且组件未卸载；卸载时调 `dispose()`。
 */
export function useGuardedRequest() {
  const disposed = ref(false);
  let latest = 0;

  function nextRequest() {
    return ++latest;
  }

  function isCurrent(requestId: number) {
    return !disposed.value && requestId === latest;
  }

  function dispose() {
    disposed.value = true;
    latest += 1;
  }

  return { dispose, disposed, isCurrent, nextRequest };
}
