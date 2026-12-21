import type { Pinia } from 'pinia';

import type { App } from 'vue';

import { createPinia } from 'pinia';
import SecureLS from 'secure-ls';

import { getBrowserStorage } from './storage';

let pinia: Pinia;

type SecureLSStorage = {
  get(key: string): any;
  remove?(key: string): void;
  set(key: string, value: unknown): void;
};

type SecureLSCtor = new (config?: {
  encodingType?: string;
  encryptionSecret?: string;
  isCompression?: boolean;
  metaKey?: string;
}) => SecureLSStorage;

const secureLSModule = SecureLS as unknown as {
  default?: SecureLSCtor;
  SecureLS?: SecureLSCtor;
};

const SecureLSConstructor =
  secureLSModule.default ??
  secureLSModule.SecureLS ??
  (SecureLS as unknown as SecureLSCtor);

export interface InitStoreOptions {
  /**
   * @zh_CN 应用名,由于 @vben/stores 是公用的，后续可能有多个app，为了防止多个app缓存冲突，可在这里配置应用名,应用名将被用于持久化的前缀
   */
  namespace: string;
}

/**
 * @zh_CN 初始化pinia
 */
export async function initStores(app: App, options: InitStoreOptions) {
  const { createPersistedState } = await import('pinia-plugin-persistedstate');
  pinia = createPinia();
  const { namespace } = options;
  // SecureLS 在这里只是本地持久化数据的混淆，不是安全边界：
  // VITE_APP_STORE_SECURE_KEY 会随 JS bundle 发到浏览器，任何能读到 bundle
  // 或 localStorage 的人（包括 XSS）都能解密，因此它保护不了 accessToken
  // 这类凭证。密钥必须由部署环境在构建时注入，禁止提交真实值进仓库。
  const storeSecureKey = import.meta.env.VITE_APP_STORE_SECURE_KEY as
    | string
    | undefined;
  if (
    import.meta.env.PROD &&
    (!storeSecureKey || storeSecureKey === 'YOUR_SECURE_KEY_HERE')
  ) {
    console.warn(
      '[stores] VITE_APP_STORE_SECURE_KEY is not set. Persisted store data is stored without a deployment-provided key; inject a fresh random secret at build/deploy time.',
    );
  }
  const ls = new SecureLSConstructor({
    encodingType: 'aes',
    encryptionSecret: storeSecureKey,
    isCompression: true,
    metaKey: `${namespace}-secure-meta`,
  });
  // access store 已改 sessionStorage 持久化；清掉旧版留在 localStorage
  // （含 SecureLS 形态）的 core-access 残留，避免旧 token 长期躺在盘上。
  try {
    ls.remove?.(`${namespace}-core-access`);
    globalThis.localStorage?.removeItem(`${namespace}-core-access`);
  } catch {
    // 存储不可用时忽略，不阻断启动
  }
  pinia.use(
    createPersistedState({
      // key $appName-$store.id
      key: (storeKey) => `${namespace}-${storeKey}`,
      storage: import.meta.env.DEV
        ? getBrowserStorage()
        : {
            getItem(key) {
              return ls.get(key);
            },
            setItem(key, value) {
              ls.set(key, value);
            },
          },
    }),
  );
  app.use(pinia);
  return pinia;
}

export function resetAllStores() {
  if (!pinia) {
    console.error('Pinia is not installed');
    return;
  }
  const allStores = (pinia as any)._s;
  for (const [_key, store] of allStores) {
    store.$reset();
  }
}
