# Kohaku（琥珀）

面向 **Windows PC 桌面端**的一站式二次元内容管理与消费客户端，整合 **Galgame 本地管理**、**PC 追番与弹幕播放**、**统一年度热力图仪表盘**。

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
