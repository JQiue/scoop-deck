import { Clipboard, context, signal } from "nsh";
import { Application } from "nsh/desktop";
import { notify as showToast, type ToastKind } from "./toast";
import { confirm, confirmLive } from "./confirm";
import {
  Scoop,
  type CatalogProgress,
  type ScoopApp,
  type ScoopBucket,
  type ScoopCatalogApp,
  type ScoopDetails,
  type ScoopKnownBucket,
} from "scoop-deck/native";
import { formatBytes } from "./ui";
import { createInstalledFilters } from "./filters";
import { createQueue } from "./queue";
import { createSearch } from "./search";
import { t } from "./i18n";
import {
  FILTER_ALL_BUCKETS,
  TAB_INSTALLED,
  hasUpdate,
  type InstalledStatus,
  type Job,
  type JobKind,
} from "./types";

export * from "./types";

const HTTP_URL = /^https?:\/\/\S+$/i;
const APP_NAME = /^[A-Za-z0-9][A-Za-z0-9._+-]*$/;

/** 应用名是否符合 Scoop 的常规命名（字母数字开头，只含字母数字与 . _ + -）。 */
export function isValidAppName(name: string): boolean {
  return APP_NAME.test(name);
}

/** Scoop 用清单文件名作为应用名：`.../foo.json` → `foo`。 */
export function manifestAppName(raw: string): string {
  const clean = raw.trim().split(/[?#]/, 1)[0].replace(/\/+$/, "");
  const base = clean.split("/").pop() ?? "";

  try {
    return decodeURIComponent(base).replace(/\.json$/i, "").trim();
  } catch {
    return "";
  }
}

/** 从清单地址推导出的合法应用名；地址或应用名不合法时返回空字符串。 */
export function manifestUrlName(raw: string): string {
  if (!HTTP_URL.test(raw.trim())) {
    return "";
  }

  const name = manifestAppName(raw);
  return isValidAppName(name) ? name : "";
}

/** 清单地址是否为 http(s)，并且能从文件名推导出合法的应用名。 */
export function isManifestUrl(raw: string): boolean {
  return manifestUrlName(raw) !== "";
}

export function createDeck() {
  const tab = signal(TAB_INSTALLED);
  /** null = 正在检查；false = 没装 Scoop；true = 可以正常加载。 */
  const scoopAvailable = signal<boolean | null>(null);
  const apps = signal<ScoopApp[]>([]);
  const loadingApps = signal(true);
  const catalog = signal<ScoopCatalogApp[]>([]);
  const loadingCatalog = signal(true);
  /** 本次目录重扫的进度；命中缓存或空闲时为 null。 */
  const catalogProgress = signal<CatalogProgress | null>(null);
  const buckets = signal<ScoopBucket[]>([]);
  const knownBuckets = signal<ScoopKnownBucket[]>([]);
  const loadingBuckets = signal(true);
  const query = signal("");
  const newBucket = signal("");
  const newBucketRepo = signal("");
  const editing = signal<string | null>(null);
  const editRepo = signal("");
  /** 所有任务：等待 → 下载 → 待安装 → 安装。 */
  const jobs = signal<Job[]>([]);
  /** 已安装页的筛选条件：关键词、更新状态、bucket。 */
  const installedQuery = signal("");
  const installedStatus = signal<InstalledStatus>("all");
  const bucketFilter = signal(FILTER_ALL_BUCKETS);
  /** 正在导入的 Scoopfile 路径（导入期间不再接受其它操作）。 */
  const importing = signal<string | null>(null);
  /** 正在执行 `scoop update`（更新 Scoop 与 bucket）。 */
  const updatingScoop = signal(false);
  /** 刚完成的任务，用来短暂高亮那一行。 */
  const recentlyDone = signal<string | null>(null);
  /** 详情面板 */
  const detailOpen = signal(false);
  const detailName = signal<string | null>(null);
  const detail = signal<ScoopDetails | null>(null);
  const detailLoading = signal(false);
  /** 复制包名后的短暂成功态。 */
  const copyDone = signal(false);
  const error = signal<string | null>(null);
  // 增删 bucket 会改变可安装包清单；重扫要读几千个 manifest，所以只在需要时做。
  let catalogChanged = false;

  // 启动时先读上次的已安装快照，列表立即出现；随后照常完整刷新。
  let installedCacheChecked = false;
  let installedSnapshotShown = false;
  /** “全部更新”里包含 ScoopDeck 自身时，等其他应用成功后再退出由助手更新。 */
  let pendingSelfUpdate: string | null = null;

  async function loadInstalled() {
    if (scoopAvailable() !== true) {
      return;
    }

    if (!installedSnapshotShown) {
      loadingApps.set(true);
    }

    try {
      apps.set(await Scoop.installed());
      installedSnapshotShown = true;
    } catch (cause) {
      error.set(String(cause));
    } finally {
      loadingApps.set(false);
    }
  }

  async function loadCatalog() {
    if (scoopAvailable() !== true) {
      return;
    }

    loadingCatalog.set(true);
    catalogProgress.set(null);
    try {
      catalog.set(
        await Scoop.catalog((progress) => catalogProgress.set(progress)),
      );
    } catch (cause) {
      error.set(String(cause));
    } finally {
      loadingCatalog.set(false);
      catalogProgress.set(null);
    }
  }

  async function loadBuckets() {
    if (scoopAvailable() !== true) {
      return;
    }

    loadingBuckets.set(true);
    try {
      buckets.set(await Scoop.buckets());
    } catch (cause) {
      error.set(String(cause));
    } finally {
      loadingBuckets.set(false);
    }
  }

  /** Scoop 内置的已知 bucket（含是否已启用）。 */
  async function loadKnownBuckets() {
    if (scoopAvailable() !== true) {
      return;
    }

    try {
      knownBuckets.set(await Scoop.knownBuckets());
    } catch (cause) {
      error.set(String(cause));
    }
  }

  /** 启动时先确认 Scoop 在不在；不在就停在引导页，不加载列表。 */
  async function checkScoop() {
    scoopAvailable.set(null);

    // 先并行读快照和可用性；Scoop 可用时在挂载列表前把快照放进 apps，
    // 这样首帧直接是已安装列表，不出现“正在读取已安装的应用”。
    const cached = !installedCacheChecked
      ? Promise.resolve()
          .then(() => Scoop.installedCached())
          .catch(() => null)
      : Promise.resolve(null);
    let available = false;

    try {
      available = await Scoop.available();
    } catch {
      available = false;
    }

    if (available) {
      const snapshot = await cached;
      installedCacheChecked = true;

      if (Array.isArray(snapshot) && apps().length === 0) {
        installedSnapshotShown = true;
        apps.set(snapshot);
        loadingApps.set(false);
      }
    }

    scoopAvailable.set(available);

    if (available) {
      await Promise.all([
        loadInstalled(),
        loadCatalog(),
        loadBuckets(),
        loadKnownBuckets(),
      ]);
    }
  }

  /** 右下角弹一条几秒后自动消失的提示。 */
  function notify(text: string, kind: ToastKind = "info") {
    showToast(text, kind);
  }

  /** 打开包详情面板。 */
  async function openDetails(name: string) {
    detailName.set(name);
    detail.set(null);
    detailLoading.set(true);
    copyDone.set(false);
    detailOpen.set(true);

    try {
      detail.set(await Scoop.details(name));
    } catch (cause) {
      error.set(String(cause));
      detailOpen.set(false);
      detailName.set(null);
    } finally {
      detailLoading.set(false);
    }
  }

  /** 复制包名：按钮短暂变成对勾，不再弹 toast。 */
  async function copyName(name: string) {
    try {
      await Clipboard.writeText(name);
      copyDone.set(true);
      setTimeout(() => copyDone.set(false), 1600);
    } catch (cause) {
      error.set(String(cause));
    }
  }

  /** 从详情面板直接安装（先收起面板再走确认框）。 */
  function installFromDetails() {
    const data = detail();

    if (!data) {
      return;
    }

    closeDetails();
    void installApp({
      name: data.name,
      version: data.version,
      description: data.description,
      bucket: data.bucket,
    });
  }

  /** 从详情面板直接更新。 */
  function updateFromDetails() {
    const data = detail();

    if (!data) {
      return;
    }

    closeDetails();
    void updateApp({
      name: data.name,
      installedVersion: data.installedVersion,
      latestVersion: data.version,
      description: data.description,
      bucket: data.bucket,
    });
  }

  /** 关闭面板：先播完退出动画，再丢掉内容。 */
  function closeDetails() {
    detailOpen.set(false);
    setTimeout(() => {
      if (!detailOpen()) {
        detailName.set(null);
        detail.set(null);
      }
    }, 300);
  }

  /** 操作结束后刷新受影响的列表。 */
  async function refreshAfterAction() {
    await Promise.all([loadInstalled(), loadBuckets(), loadKnownBuckets()]);

    if (catalogChanged) {
      catalogChanged = false;
      await loadCatalog();
    }
  }

  /** bucket 之类的一次性操作：执行期间不接受另一个。 */
  async function runAction(action: () => Promise<void>) {
    if (isBusy()) {
      return;
    }

    error.set(null);

    try {
      await action();
    } catch (cause) {
      error.set(String(cause));
    } finally {
      void refreshAfterAction();
    }
  }

  /** 有任务正在下载或安装。 */
  function isBusy(): boolean {
    return (
      importing() !== null ||
      updatingScoop() ||
      jobs().some(
        (job) => job.status === "downloading" || job.status === "installing",
      )
    );
  }

  const queue = createQueue({
    jobs,
    error,
    recentlyDone,
    notify,
    refreshAfterAction,
    onIdle: ({ failed, cancelled }) => {
      if (!pendingSelfUpdate) {
        return;
      }

      const name = pendingSelfUpdate;
      pendingSelfUpdate = null;

      if (failed > 0 || cancelled > 0) {
        notify(t("deck.selfUpdateDeferred"), "warning");
        return;
      }

      void runSelfUpdate(name);
    },
  });
  const { jobOf, enqueue } = queue;

  /** 该应用是否就是当前正在运行的 ScoopDeck 自身。 */
  async function isSelfUpdate(name: string): Promise<boolean> {
    try {
      return await Scoop.isSelf(name);
    } catch {
      return false;
    }
  }

  function confirmSelfUpdate(name: string): Promise<boolean> {
    return confirm({
      title: t("deck.selfUpdateTitle", { name }),
      description: t("deck.selfUpdateDesc"),
      actionLabel: t("deck.selfUpdateAction"),
      cancelLabel: t("common.cancel"),
    });
  }

  /** 启动外部更新助手，然后退出当前进程；助手更新完成后会重新启动 ScoopDeck。 */
  async function runSelfUpdate(name: string) {
    try {
      await Scoop.selfUpdate(name);
      Application.quit();
    } catch (cause) {
      error.set(String(cause));
    }
  }

  /** 预览并确认安装：先算出要下载多少，再弹确认框。 */
  /**
   * 立即弹出确认框（大小先显示“计算中”），下载大小异步回填。
   * HEAD 预检慢或失败不会阻塞用户确认。
   */
  function confirmWithSize(input: {
    title: string;
    actionLabel: string;
    name: string;
    describe: (size: string) => string;
  }): Promise<boolean> {
    const handle = confirmLive({
      title: input.title,
      description: input.describe(t("deck.sizeCalculating")),
      actionLabel: input.actionLabel,
      cancelLabel: t("common.cancel"),
    });
    let resolved = false;
    const timer = setTimeout(() => {
      if (!resolved) {
        handle.update({
          description: input.describe(t("deck.sizeUnknown")),
        });
      }
    }, 2000);
    const finish = (bytes: number) => {
      resolved = true;
      clearTimeout(timer);
      handle.update({
        description: input.describe(
          bytes > 0
            ? t("deck.sizeKnown", { size: formatBytes(bytes) })
            : t("deck.sizeUnknown"),
        ),
      });
    };

    void Scoop.downloadSize(input.name).then(finish).catch(() => finish(0));

    return handle.result.then((ok) => {
      resolved = true;
      clearTimeout(timer);
      return ok;
    });
  }

  /** 预览并确认安装：确认框立即弹出，下载大小异步填入。 */
  async function installApp(app: ScoopCatalogApp) {
    if (jobOf(app.name, "install")) {
      return;
    }

    const ok = await confirmWithSize({
      title: t("deck.installTitle", { name: app.name }),
      actionLabel: t("common.install"),
      name: app.name,
      describe: (size) =>
        t("deck.installDesc", {
          bucket: app.bucket,
          version: app.version,
          size,
        }),
    });

    if (ok) {
      enqueue({ name: app.name, kind: "install" });
    }
  }

  /** 从 URL 清单安装：不预下载，Scoop 自己下载并输出进度。 */
  function installFromUrl(rawUrl: string) {
    const url = rawUrl.trim();
    const name = manifestUrlName(url);

    if (!name) {
      error.set(t("search.urlInvalid"));
      return;
    }

    if (jobOf(name, "install")) {
      return;
    }

    enqueue({ name, kind: "install", url });
  }

  /** 把有更新的包全部排队（先确认一次）。列表来自当前筛选结果。 */
  async function updateAll(list: ScoopApp[]) {
    if (list.length === 0) {
      return;
    }

    const selfFlags = await Promise.all(
      list.map((app) => isSelfUpdate(app.name)),
    );
    const selfApp = list.find((_, index) => selfFlags[index]);
    const others = list.filter((_, index) => !selfFlags[index]);

    // 只有 ScoopDeck 自身：走退出-更新-重启流程。
    if (selfApp && others.length === 0) {
      if (await confirmSelfUpdate(selfApp.name)) {
        await runSelfUpdate(selfApp.name);
      }

      return;
    }

    const names = others
      .slice(0, 6)
      .map((app) => app.name)
      .join(t("deck.listSeparator"));
    const more = others.length > 6 ? t("deck.updateAllMore") : "";
    const selfNote = selfApp ? ` ${t("deck.selfUpdateAllNote")}` : "";
    const ok = await confirm({
      title: t("deck.updateAllTitle", { count: others.length }),
      description: t("deck.updateAllDesc", { names, more }) + selfNote,
      actionLabel: t("deck.startUpdate"),
      cancelLabel: t("common.cancel"),
    });

    if (!ok) {
      return;
    }

    if (selfApp) {
      pendingSelfUpdate = selfApp.name;
    }

    for (const app of others) {
      enqueue({ name: app.name, kind: "update" });
    }
  }

  /** 预览并确认更新：确认框立即弹出，下载大小异步填入。 */
  async function updateApp(app: ScoopApp) {
    if (jobOf(app.name, "update")) {
      return;
    }

    if (await isSelfUpdate(app.name)) {
      if (await confirmSelfUpdate(app.name)) {
        await runSelfUpdate(app.name);
      }

      return;
    }

    const ok = await confirmWithSize({
      title: t("deck.updateTitle", { name: app.name }),
      actionLabel: t("common.update"),
      name: app.name,
      describe: (size) =>
        t("deck.updateDesc", {
          from: app.installedVersion,
          to: app.latestVersion ?? t("deck.updateLatest"),
          size,
        }),
    });

    if (ok) {
      enqueue({ name: app.name, kind: "update" });
    }
  }

  async function uninstallApp(name: string) {
    if (jobOf(name, "uninstall")) {
      return;
    }

    const ok = await confirm({
      title: t("deck.uninstallTitle"),
      description: t("deck.uninstallDesc", { name }),
      actionLabel: t("common.uninstall"),
      cancelLabel: t("common.cancel"),
      tone: "danger",
    });

    if (ok) {
      enqueue({ name, kind: "uninstall" });
    }
  }

  async function addBucket() {
    const name = newBucket().trim();

    if (isBusy() || !name) {
      return;
    }

    const repo = newBucketRepo().trim();
    catalogChanged = true;
    // 乐观清空输入框；失败时错误显示在顶部，用户重填即可。
    newBucket.set("");
    newBucketRepo.set("");

    await runAction(() => Scoop.addBucket(name, repo || undefined));
  }

  /** 添加一个已知 bucket：等价于 `scoop bucket add <name>`。 */
  async function addKnownBucket(name: string) {
    if (isBusy()) {
      return;
    }

    catalogChanged = true;
    await runAction(() => Scoop.addBucket(name, undefined));
  }

  async function removeBucket(name: string) {
    if (isBusy()) {
      return;
    }

    const ok = await confirm({
      title: t("deck.bucketRemoveTitle"),
      description: t("deck.bucketRemoveDesc", { name }),
      actionLabel: t("common.delete"),
      cancelLabel: t("common.cancel"),
      tone: "danger",
    });

    if (ok) {
      catalogChanged = true;
      await runAction(() => Scoop.removeBucket(name));
    }
  }

  function startEdit(bucket: ScoopBucket) {
    if (isBusy()) {
      return;
    }

    editRepo.set(bucket.source ?? "");
    editing.set(bucket.name);
  }

  async function saveBucket() {
    const name = editing();
    const url = editRepo().trim();

    if (!name || !url || isBusy()) {
      return;
    }

    error.set(null);

    try {
      await Scoop.setBucketSource(name, url);
      // 保存成功后收起编辑栏；失败则保留，用户改完可以重试。
      editing.set(null);
    } catch (cause) {
      error.set(String(cause));
    } finally {
      void refreshAfterAction();
    }
  }

  /** 导入 Scoopfile 后：清单可能变了，下一次刷新时重扫。 */
  async function refreshAfterImport() {
    catalogChanged = true;
    await Promise.all([loadInstalled(), loadBuckets()]);
  }

  const filters = createInstalledFilters({
    apps,
    installedQuery,
    installedStatus,
    bucketFilter,
  });
  const search = createSearch({ catalog, query });

  return {
    tab,
    scoopAvailable,
    apps,
    loadingApps,
    catalog,
    loadingCatalog,
    catalogProgress,
    buckets,
    knownBuckets,
    loadingBuckets,
    query,
    newBucket,
    newBucketRepo,
    editing,
    editRepo,
    jobs,
    installedQuery,
    installedStatus,
    bucketFilter,
    importing,
    updatingScoop,
    recentlyDone,
    detailOpen,
    detailName,
    detail,
    detailLoading,
    copyDone,
    error,
    loadInstalled,
    loadCatalog,
    loadBuckets,
    checkScoop,
    notify,
    openDetails,
    copyName,
    installFromDetails,
    updateFromDetails,
    closeDetails,
    refreshAfterAction,
    runAction,
    isBusy,
    jobOf: queue.jobOf,
    removeJob: queue.removeJob,
    retryJob: queue.retryJob,
    cancelJob: queue.cancelJob,
    installApp,
    installFromUrl,
    updateAll,
    updateApp,
    uninstallApp,
    addBucket,
    addKnownBucket,
    removeBucket,
    startEdit,
    saveBucket,
    refreshAfterImport,
    hasUpdate,
    ...filters,
    ...search,
  };
}

export type Deck = ReturnType<typeof createDeck>;

export const DeckContext = context<Deck | null>(null);

export function useDeck(): Deck {
  const deck = DeckContext();

  if (!deck) {
    throw new Error(t("deck.contextError"));
  }

  return deck;
}
