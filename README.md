# Kohaku（琥珀）

面向 **Windows PC 桌面端**的一站式二次元内容管理与消费客户端，整合 **Galgame 本地管理**、**PC 追番与弹幕播放**、**统一年度热力图仪表盘** 与 **高自由度毛玻璃动态主题**。

> 零私服依赖：全部直连公开官方 API（Bangumi、VNDB、YMGal、弹弹play）与公开字幕组 RSS，所有个人库数据、播放记录与设置均保存在本机 SQLite 数据库中。

---

## 核心功能

### 1. Galgame 管理
- **本地导入与检索**：支持选择 `.exe`、扫描目录、直接拖拽导入，支持自定义分组、游玩状态、标签与多维筛选。
- **多源元数据刮削与字段合并**：主进程并发聚合 **VNDB / Bangumi / YMGal**，支持字段级自由勾选合并，封面与背景图自动缓存到本地。
- **Windows 原生联动启动**：支持直接启动、**Locale Emulator（转区启动）**、联动 **Magpie** 超分以及自定义命令行参数与工作目录。
- **游玩时长统计**：优先追踪子进程，针对启动器/壳程序自动降级轮询监控，精确记录每次游玩会话与累计时长。
- **存档 `.zip` 快照备份**：支持 `%APPDATA%` 等 Windows 环境变量展开；**恢复存档前强制自动备份当前存档**，防止误操作丢档。
- **NSFW 安全模式**：支持顶部按钮与快捷键一键遮罩敏感条目。

### 2. PC 追番与混合播放
- **Bangumi 追番同步**：支持应用内快捷登录与个人令牌鉴权，同步在看/想看/看过列表与分集进度。
- **内置公开字幕组 BT/RSS 源 + 边下边播**：内置蜜柑计划（Mikan）、动漫花园（DMHY）、ACG.RIP、Nyaa 公开 RSS 检索，支持内置顺序缓冲边下边播、复制磁力与下载 `.torrent`。
- **外部规则与私有媒体源**：支持导入外部 JSON 规则订阅（热更新不覆盖本地源开关与优先级），支持浏览和播放本地目录 / WebDAV / Jellyfin 私有媒体库。
- **混合播放与弹幕**：内置 `hls.js` + `<video>` + Canvas 防重叠弹幕引擎（接入弹弹play 与本地缓存）；可选一键切换外部 `mpv.exe`（Named Pipe 实时进度监听），播放达阈值自动同步 Bangumi 已看。

### 3. 统一仪表盘与定制主题
- **合并统计看板**：52 周「推 Gal + 看番」合并热力图、近 12 个月时长分布、连续活跃天数、快捷续玩与快捷续看。
- **高度可定制 UI**：自定义壁纸、模糊度与遮罩透明度、毛玻璃质感、强调色、暗/浅色模式与主题预设导入导出。
- **数据安全**：敏感凭证通过 Electron `safeStorage`（Windows DPAPI）加密存储，支持 SQLite 数据库备份与保护性恢复、历史数据迁移（WhiteCloud / Playnite / JSON）。

---

## 技术栈

- **桌面容器**：Electron + `electron-vite` + `electron-builder`
- **前端界面**：React 19 + TypeScript + Tailwind CSS v4 + Framer Motion + Zustand + TanStack Query
- **本地存储**：`better-sqlite3`（WAL 模式）+ Drizzle ORM
- **播放与解析**：`hls.js`、HTML5 Canvas 弹幕、`torrent-stream`、`cheerio`、外部 `mpv.exe` Named Pipe IPC

---

## 快速开始

### 环境要求
- Windows 10 / 11 (x64)
- Node.js 20+
- `pnpm` 9+

### 安装依赖与启动开发

```bash
pnpm install
pnpm dev
```

### 常用命令

```bash
# 类型检查（Main / Preload / Renderer）
pnpm run typecheck

# 构建三端产物（输出至 out/）
pnpm run build

# 打包 Windows NSIS 安装程序（支持自定义安装路径，产物输出至 release/）
pnpm run dist:win

# 仅生成免安装目录用于快速测试
pnpm run dist:dir

# 重新编译 better-sqlite3 原生模块（切换 Electron 版本后需要）
pnpm run rebuild:native
```

---

## 致谢与数据来源

本项目不依赖任何私有中转服务器，元数据、弹幕与追番能力均来自以下公开服务（请合理控制请求频率并遵守各平台使用条款）：

- [Bangumi 番组计划](https://bgm.tv/)
- [VNDB (The Visual Novel Database)](https://vndb.org/)
- [YMGal 月幕 Galgame](https://www.ymgal.games/)
- [弹弹play](https://www.dandanplay.com/)

---

## 免责声明

1. 本项目仅作为**个人合法拥有的本地资源管理工具**及公开元数据 / 公开 RSS 聚合客户端，**不存储、不托管、不分发**任何受版权保护的游戏、视频、字幕或种子文件。
2. 用户在使用外部规则订阅、RSS 检索或私有媒体源时，应自行承担合规责任，遵守所在国家或地区的法律法规。
3. 本项目为个人开源项目，与上述任何第三方平台或商业作品版权方无官方关联。

---

## License

本项目基于 [MIT License](./LICENSE) 开源。
