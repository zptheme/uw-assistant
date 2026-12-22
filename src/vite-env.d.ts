/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly MIAODA_CLIENT_BASE_PATH: string;
  /** GitHub 仓库 owner/repo，APP 在线更新读取 Latest Release */
  readonly VITE_GITHUB_REPO?: string;
}
