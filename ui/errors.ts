// 后端错误以 `scoopdeck:<code>:<detail>` 形式返回；这里把 code 映射成
// 本地化标题，原始 detail 留给错误横幅展开/复制。
import { t } from "./i18n";

export interface ParsedError {
  /** 机器可读的错误分类；普通文本/校验错误为空字符串。 */
  code: string;
  /** 原始详情（Scoop 输出等），保持原文。 */
  detail: string;
}

const PREFIX = "scoopdeck:";

const TITLE_KEYS: Record<string, string> = {
  installed: "error.installed",
  catalog: "error.catalog",
  buckets: "error.buckets",
  settings: "error.settings",
  cache: "error.cache",
  export: "error.export",
  picker: "error.picker",
  import: "error.import",
  updateScoop: "error.updateScoop",
  cleanup: "error.cleanup",
  download: "error.download",
  details: "error.details",
  install: "error.install",
  uninstall: "error.uninstall",
  update: "error.update",
  bucket: "error.bucket",
};

/** 拆开后端错误；没有前缀的字符串视为普通详情。 */
export function parseError(raw: string): ParsedError {
  if (!raw.startsWith(PREFIX)) {
    return { code: "", detail: raw };
  }

  const rest = raw.slice(PREFIX.length);
  const index = rest.indexOf(":");

  if (index < 0) {
    return { code: rest, detail: "" };
  }

  return { code: rest.slice(0, index), detail: rest.slice(index + 1) };
}

/** 错误分类的本地化标题；普通文本返回空字符串。 */
export function errorTitle(code: string): string {
  if (code === "") {
    return "";
  }

  return t((TITLE_KEYS[code] ?? "error.failed") as Parameters<typeof t>[0]);
}
