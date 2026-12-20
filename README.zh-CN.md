# ScoopDeck

[English](./README.md) | 简体中文

![GitHub Release](https://img.shields.io/github/v/release/JQiue/scoop-deck)
![GitHub Issues or Pull Requests](https://img.shields.io/github/issues/JQiue/scoop-deck)
![GitHub commit activity](https://img.shields.io/github/commit-activity/t/JQiue/scoop-deck)
![GitHub Downloads (all assets, all releases)](https://img.shields.io/github/downloads/JQiue/scoop-deck/total)
![GitHub License](https://img.shields.io/github/license/JQiue/scoop-deck)
![Code Lines](https://img.shields.io/endpoint?url=https://ghloc.vercel.app/api/JQiue/scoop-deck/badge?filter=(\.rs|\.tsx?)$)

Windows 上的 [Scoop](https://scoop.sh) 图形界面。界面用 TSX、nsh 和 nsh-omarchy 组件编写；Rust 负责读写 Scoop 的清单、缓存和配置，实际的安装、更新与卸载交给 `scoop`。

ScoopDeck 直接整理本机的 Scoop 环境，把它变成一个可搜索、可筛选、可排队的桌面应用。

> 仅支持 Windows 10 1809+ 和 Windows 11。界面支持简体中文和英文，默认跟随 Windows 语言，可在设置中切换。

## 截图

| 已安装 | 包详情 |
| --- | --- |
| ![已安装列表](docs/screenshots/installed.png) | ![包详情](docs/screenshots/details.png) |

![设置页](docs/screenshots/settings.png)

## 功能

- **本地 Scoop 总览**：直接读取本机已安装的应用和 bucket 清单，目录始终反映实际可用的软件。
- **快速包搜索**：按名称和描述检索所有已添加的 bucket，名称匹配优先，并限制单次渲染数量，大清单也能快速响应。
- **集中的包详情**：把清单信息和本机安装状态放进侧边页，可一键复制包名。
- **从 URL 安装**：直接通过 Scoop 清单地址安装应用，用 ScoopDeck 的下载器预下载，并把该地址作为后续更新来源。
- **下载并行、安装串行**：最多同时下载 3 个包，安装和卸载逐个执行，并显示阶段与百分比进度。
- **安全的任务控制**：排队和下载阶段可以取消；进入校验、解压或收尾后任务会执行到底，失败任务可以重试或忽略。
- **Bucket 管理**：添加已知或自定义 bucket，编辑来源地址，删除时保留已安装的应用。
- **Scoop 设置与维护**：集中处理常用 Scoop 配置、Scoopfile 备份与恢复，以及缓存清理。
- **桌面原生体验**：单实例运行，恢复上次的窗口位置，窄窗口下自动把表格改为卡片。

## 安装

### 环境要求

- Windows 10 1809+ 或 Windows 11。
- 已安装 [Scoop](https://scoop.sh) 并可在 `PATH` 中调用。ScoopDeck 也会检查默认安装路径。

### 用 Scoop 安装

最新 Release 附带生成好的 `scoop-deck.json` 清单，其中包含压缩包的 hash。通过它安装还会创建开始菜单快捷方式：

```powershell
scoop install https://github.com/JQiue/scoop-deck/releases/latest/download/scoop-deck.json
```

之后更新：

```powershell
scoop update scoop-deck
```

### 从 GitHub Releases 下载

从[最新 Release](https://github.com/JQiue/scoop-deck/releases/latest) 下载 `ScoopDeck.zip`，或在 PowerShell 中执行：

```powershell
Invoke-WebRequest "https://github.com/JQiue/scoop-deck/releases/latest/download/ScoopDeck.zip" -OutFile ScoopDeck.zip
Expand-Archive ScoopDeck.zip -DestinationPath .
.\ScoopDeck\ScoopDeck.exe
```

保留 `ScoopDeck.exe` 旁边的 `nsh/` 文件夹，运行解压后的副本。要校验下载，可把压缩包的 SHA-256 与 Release 里 `scoop-deck.json` 的 `hash` 对比：

```powershell
(Get-FileHash .\ScoopDeck.zip -Algorithm SHA256).Hash.ToLower()
```

Windows SmartScreen 可能提示风险；确认 hash 一致后再继续。

## 工作原理与数据文件

- **已安装列表**：并行读取 `<Scoop Root>\apps\<app>\current` 下新旧两套清单文件。最新版本来自 bucket 清单；通过 URL 清单安装的包优先请求远端清单，失败时退回本机清单。上次结果快照缓存在 `installed.json`，启动时先立即展示，再在后台刷新。
- **清单缓存**：扫描所有 bucket 的清单，按 git `HEAD` 缓存；非 git bucket 使用目录修改时间。
- **预下载**：按目标架构选出下载地址，用 Scoop 的缓存文件名规则写入缓存：`<app>#<version>#<sha256(原始 url，包含片段)[0..7]><ext>`。先写 `<name>.download`，清单提供 hash 时先校验，再改名，最后交给 Scoop 安装或更新。任一步失败时，改由 Scoop 自己下载。
- **进度**：解析重定向后的 Scoop 输出，取得下载总量以及校验、解压、收尾阶段，同时观察缓存文件增长。
- **自身更新**：更新 ScoopDeck 自身时会先退出应用，由外部助手执行 `scoop update scoop-deck`，完成后自动启动新版本。批量更新时 ScoopDeck 自身排到最后，只有其他更新没有失败或取消时才执行。
- **设置写回**：原子替换 Scoop 的配置文件并保留未知键，只有白名单里的布尔项和文本项可写。

### 数据与状态路径

| 路径 | 用途 |
| --- | --- |
| `%USERPROFILE%\.config\scoop\config.json` | Scoop 配置。 |
| `%LOCALAPPDATA%\ScoopDeck\settings.json` | ScoopDeck 设置。 |
| `%LOCALAPPDATA%\ScoopDeck\catalog.json` | 包清单缓存。 |
| `%LOCALAPPDATA%\ScoopDeck\installed.json` | 上次已安装列表快照，启动时先展示再后台刷新。 |
| `%APPDATA%\io.github.jqiue.scoopdeck\storage.json` | 界面状态：窗口位置、主题、语言。 |
| `<Scoop Root>\cache\` | Scoop 下载缓存，通常为 `%USERPROFILE%\scoop\cache`。 |

## 开发

构建需要 Rust 1.97+、MSVC 工具链和 nsh 0.10.1+。

| 命令 | 说明 |
| --- | --- |
| `nsh run` | 启动开发宿主；TSX 热更新，Rust 改动会重新构建并重启宿主。 |
| `nsh check` | TypeScript 类型检查和 `cargo check`，并重新生成 `.nsh/` 类型与宿主 crate。 |
| `nsh test` | Rust 单元测试和无头 `ui/App.test.tsx`。 |
| `nsh package --target windows` | 打包 Windows 版本，输出到 `.nsh\out`。 |
| `nsh add nsh-omarchy@0.5.0` | 安装 `nsh.json` 里固定的 nshm 依赖。 |
| `cargo fmt` | 格式化 Rust 代码。 |

会访问网络、真实 Scoop 缓存或桌面对话框的测试默认忽略：

```powershell
cargo test --manifest-path .nsh\rust\Cargo.toml -p scoop-deck -- --ignored
```

```text
.
├─ App.tsx                 # nsh 入口，导入 ui/App
├─ nsh.json / nsh.lock     # 应用清单与锁定的 nshm 依赖
├─ theme.json              # Flexoki Light 与 Tokyo Night 主题 token
├─ locales/app.yml         # 简体中文与英文文案
├─ assets/                 # 应用图标
├─ docs/screenshots/       # README 截图
├─ ui/
│  ├─ App.tsx              # 窗口、标签页、托盘、启动检查
│  ├─ deck.ts              # 共享信号、加载器和操作
│  ├─ queue.ts             # 下载与安装队列
│  ├─ InstalledTab.tsx     # 已安装列表与筛选
│  ├─ SearchTab.tsx        # 清单搜索
│  ├─ BucketsTab.tsx       # Bucket 管理
│  ├─ SettingsTab.tsx      # 设置与维护
│  ├─ DetailSheet.tsx      # 包详情
│  ├─ QueueIndicator.tsx   # 队列状态 chip 与弹层
│  ├─ toast.tsx / tooltip.tsx # 通知与长文本提示
│  ├─ theme.ts / i18n.ts   # 外观与语言
│  └─ ui.tsx / types.ts    # 共享样式、工具与类型
├─ src/
│  ├─ lib.rs               # Scoop API、清单读取、清单缓存
│  ├─ download.rs          # 预下载与 hash 校验
│  ├─ process.rs           # Scoop 进程与进度解析
│  └─ settings.rs          # 配置读写、缓存统计、导入导出
└─ AGENTS.md               # 开发约定与 Scoop 集成约束
```

日常开发在 `dev` 分支；发布时把 `dev` 合并进 `main`，以 `v` 开头的版本标签只在 `main` 上创建。发布流程会检查标签位于 `main`，且版本号与 `nsh.json` 一致，然后发布 Windows 压缩包和生成的 Scoop 清单。

CI 在拉取请求、推送到 `dev` 和 `main`、以及手动触发时运行，没有定时任务。只改文档的提交会跳过；同一分支或 PR 上的新推送会取消尚未完成的旧运行。

框架注意事项和 Scoop 集成约束见 [AGENTS.md](AGENTS.md)。

## 故障排查

- **还没有可安装的包**：到 Bucket 页添加 bucket，点「立即更新」，或删除 `%LOCALAPPDATA%\ScoopDeck\catalog.json` 后重启。
- **下载失败或停在「等待数据」**：检查网络和代理设置；GitHub 慢时可填写「GitHub 下载代理」。预下载失败时 ScoopDeck 会改用 Scoop 的下载器；点击顶部错误提示可查看完整信息。
- **关闭窗口后进程还在**：关闭只是收进托盘，让排队中的下载继续。右键托盘图标选「退出」即可结束进程。
- **升级 nsh 后出现 `no module scoop-deck/native`**：删除 `.nsh` 后重新构建。

## 许可证

[MIT](LICENSE) © 2026 JQiue
