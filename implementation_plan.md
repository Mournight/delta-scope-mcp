# DeltaScope — 面向文本模型的前端动态调试 MCP

## 一、核心目标（不可偏离）

本项目名称：**DeltaScope**

它是一个 MCP server，核心目标：

1. 让**不支持图像/视频输入**的强代码模型，也能理解前端动态行为
2. 不再依赖"整页静态截图 + 人工肉眼验收"
3. 用 **初始静态界面图谱 + 后续增量 delta + 聚焦订阅追踪** 的方式，把前端运行过程编译成文本模型高效可读的时序语义流
4. v1 必须本地可跑、低依赖、低耦合、可测试、可复查

它**不是**：通用浏览器 agent、视频录屏工具、另一个 Playwright MCP 包装器。

---

## 二、硬性约束（不可违反）

### 约束 1：不内置大模型

- 核心观测与编译层：完全无模型
- 摘要层：默认规则/模板生成（deterministic）
- 增强摘要层：若宿主声明支持 Sampling 且用户允许，可选请求宿主模型生成 summary
- Sampling 机制依据：MCP 官方 `ctx.mcpReq.requestSampling()` API（已验证）

### 约束 2：v1 只做本地 stdio MCP

- 传输协议：`StdioServerTransport`
- 不做 HTTP server、不做 OAuth、不做远程会话
- 依据：MCP 官方建议客户端优先支持 stdio

### 约束 3：v1 只支持 Chromium

- `CDPSession` 和 `connectOverCDP()` 仅支持 Chromium（已验证）
- 不做 Firefox / WebKit 适配

### 约束 4：不引入以下内容

- browser-use 或任何完整 agent 框架
- 远程 MCP HTTP server
- 数据库（文件系统足够）
- 内置第三方 LLM SDK

---

## 三、产品三层能力定义

### 层 A：页面建图（Page Mapping）

让模型先知道界面有哪些区域、按钮、输入框、面板、弹层、列表、滚动容器、主内容区、潜在覆盖层。**先认识，再操作。**

### 层 B：聚焦订阅（Focus Subscription）

模型不用全页全量追踪，而是先选择它关心的元素或区域，只追这些目标及其关联元素的关键字段。**按需观测，节省 token。**

### 层 C：动态编译与异常归因（Delta Compilation & Anomaly Attribution）

把动作前后的动态过程压缩成：
- 结构化 semantic timeline
- 异常列表（含置信度、证据链、修复建议）
- 简洁 summary（中文一句话）
- 证据引用（关键帧 ref）

---

## 四、核心设计原则（执行者必须遵守）

### 原则 1：观测层无模型

采集、归一化、delta 编译、异常规则检测——全部不依赖 LLM。确保核心能力可测试、可复现、可离线回放。

### 原则 2：summary 分三档

| 档位 | 名称 | 基于 | 条件 |
|------|------|------|------|
| A | deterministic summary | 规则模板生成 | 默认启用，必须实现 |
| B | host-side reasoning | 宿主 AI 自读 JSON | host 自行处理，MCP 不生成 |
| C | sampling summary | `ctx.mcpReq.requestSampling()` | host 声明支持 Sampling 且用户允许 |

### 原则 3：先建图 → 再聚焦 → 再深挖

不要一上来全页重追踪。模型的标准工作流是：
`page_map` → `element_search`/`element_inspect` → `focus_set` → `timeline_start` → `page_action` → `timeline_stop` → `timeline_get_delta`

### 原则 4：默认只发"变化"

完整静态结构只在 `page_map` 时存一份，后续所有通道只发 patch / delta / semantic events。

### 原则 5：暴露语义事件，不暴露原始 event dump

不要把 MutationRecord、rrweb IncrementalSnapshot 或 CDP raw event 直接塞给模型。一切经过 semantic delta compiler 编译后才能输出。

---

## 五、技术栈

### 运行时

- **Node.js 24 LTS**（2025.10 进入 Active LTS，已验证）
- **TypeScript**（strict mode）

### MCP 框架

- `@modelcontextprotocol/sdk`（npm 包名）
- 实际 import 路径：`@modelcontextprotocol/server`（已验证）
- `zod`（import 时使用 `zod/v4` 子路径，已验证）

### 浏览器自动化

- `playwright`（仅使用 Chromium）

### DOM 增量记录

- `@rrweb/record`（浏览器端注入，需 esbuild 预构建）
- `@rrweb/replay`（仅 devDependency，用于开发期审查）

### 注入脚本构建

- `esbuild`（将 `src/runtime/inject/*.ts` 打包为浏览器端 IIFE bundle）

### 日志

- `pino`（主进程日志，输出到 stderr 或文件，绝不污染 stdout）

### 存储

- NDJSON + JSON 文件系统存储
- `msgpackr` 移至可选，v1 不安装

### 测试

- `vitest`
- `tsx`（开发运行）

### 安装命令

```bash
# 生产依赖
npm install @modelcontextprotocol/sdk zod playwright @rrweb/record pino

# 开发依赖
npm install -D typescript @types/node tsx vitest esbuild @rrweb/replay

# 安装 Chromium
npx playwright install chromium
```

> [!WARNING]
> 安装后执行者必须立即验证以下 import 能否正常解析：
> ```typescript
> import { McpServer, StdioServerTransport } from '@modelcontextprotocol/server';
> import * as z from 'zod/v4';
> ```
> 如解析失败，检查 `@modelcontextprotocol/sdk` 的 `package.json` exports 字段。

---

## 六、仓库目录结构

项目根目录：`d:\Desktop\delta-scope\`

```text
delta-scope/
├── package.json
├── tsconfig.json
├── tsconfig.inject.json          # inject 脚本的独立 tsconfig（target: ES2020, lib: DOM）
├── esbuild.inject.mjs            # 构建 inject bundle 的 esbuild 脚本
├── README.md
│
├── docs/
│   ├── research/                 # 调研产物（阶段0完成）
│   │   ├── mcp.md                #   MCP SDK/Sampling/Transport 调研
│   │   ├── playwright.md         #   Playwright CDP/aria/screencast 调研
│   │   ├── cdp.md                #   CDP DOM/DOMSnapshot/Page/Perf 调研
│   │   ├── rrweb.md              #   rrweb record/replay 拆分调研
│   │   └── web-observers.md      #   MutationObserver/getAnimations/PerfObserver 调研
│   ├── architecture/             # 架构文档
│   │   └── overview.md
│   └── testing/                  # 测试文档
│       └── test-plan.md
│
├── src/
│   ├── index.ts                  # 入口：创建 server + 连接 stdio transport
│   │
│   ├── server/                   # MCP 服务层
│   │   ├── create-server.ts      #   McpServer 实例化 + capabilities 声明
│   │   ├── register-tools.ts     #   统一注册所有 tools
│   │   ├── register-resources.ts #   统一注册所有 resources
│   │   ├── schemas.ts            #   所有 tool inputSchema/outputSchema（Zod 定义）
│   │   └── sampling.ts           #   Sampling 能力协商 + requestSampling 封装
```

目录结构续：

```text
│   ├── session/                  # 浏览器会话管理
│   │   ├── session-manager.ts    #   会话生命周期（创建/附着/列表/关闭）
│   │   ├── launch.ts             #   isolated 模式：chromium.launch()
│   │   ├── attach.ts             #   attached 模式：connectOverCDP()
│   │   └── context.ts            #   SessionContext 数据结构（browser/page/cdp 引用）
│   │
│   ├── map/                      # 页面建图引擎
│   │   ├── page-map.ts           #   page_map 主逻辑：合成界面图谱
│   │   ├── accessibility-map.ts  #   Playwright accessibility/aria snapshot 采集
│   │   ├── dom-map.ts            #   CDP DOMSnapshot 补充布局数据
│   │   ├── focus-engine.ts       #   focus_set/add/clear 逻辑 + 关联扩展
│   │   └── selector-engine.ts    #   多模式选择器（semantic/css/text/relation）
│   │
│   ├── runtime/                  # 浏览器端注入脚本（需 esbuild 构建）
│   │   └── inject/
│   │       ├── bootstrap.ts      #   注入入口：初始化 + bridge 建立
│   │       ├── rrweb-recorder.ts #   rrweb record 封装（L0 全量 DOM 流）
│   │       ├── focus-observer.ts #   L1 聚焦属性追踪（getComputedStyle 轮询，不使用 MutationObserver）
│   │       ├── animations.ts     #   document.getAnimations() 采样
│   │       ├── perf.ts           #   PerformanceObserver（longtask/layout-shift）
│   │       └── bridge.ts         #   页面↔主进程通信桥（CDP binding）
│   │
│   ├── cdp/                      # CDP 直接调用层（主进程侧）
│   │   ├── session.ts            #   CDPSession 创建与管理
│   │   ├── domsnapshot.ts        #   DOMSnapshot.captureSnapshot 封装
│   │   ├── page.ts               #   Page.getLayoutMetrics 封装
│   │   ├── performance.ts        #   PerformanceTimeline 监听
│   │   ├── log.ts                #   Log 域日志收集
│   │   └── trace.ts              #   可选 Tracing（仅 L2 深挖时启用）
```

目录结构续（末段）：

```text
│   ├── timeline/                 # 时间线与编译器核心
│   │   ├── model.ts              #   Window 数据模型定义
│   │   ├── compiler.ts           #   semantic delta compiler 主引擎
│   │   ├── delta.ts              #   delta 计算与合并规则
│   │   ├── summary.ts            #   deterministic summary 模板引擎
│   │   └── anomalies/            #   异常分析器（8 类）
│   │       ├── index.ts           #     异常引擎入口 + 统一调度
│   │       ├── visibility.ts      #     visibility_anomaly
│   │       ├── geometry.ts        #     geometry_anomaly
│   │       ├── stacking.ts        #     stacking_anomaly
│   │       ├── animation.ts       #     animation_mismatch
│   │       ├── layout-shift.ts    #     layout_instability
│   │       ├── longtask.ts        #     main_thread_jank
│   │       ├── scroll.ts          #     scroll_linked_issue
│   │       └── state-mismatch.ts  #     state_render_mismatch
│   │
│   ├── artifacts/                # 存储与导出
│   │   ├── store.ts              #   文件系统存储管理
│   │   ├── keyframes.ts          #   关键帧截图管理
│   │   └── bundle.ts             #   导出 bundle（timeline+anomalies+keyframes）
│   │
│   ├── resources/                # MCP Resources 实现
│   │   ├── session-resource.ts   #   session://<id>/page-map 等
│   │   ├── timeline-resource.ts  #   session://<id>/timeline/latest
│   │   └── anomaly-resource.ts   #   session://<id>/anomalies/latest
│   │
│   └── utils/                    # 通用工具
│       ├── logger.ts             #   pino 日志封装（→ stderr）
│       ├── ids.ts                #   唯一 ID 生成
│       ├── time.ts               #   高精度时间戳工具
│       └── json.ts               #   JSON/NDJSON 序列化工具
│
├── dist/                         # 编译输出
│   └── inject-bundle.js          #   esbuild 构建的浏览器端 IIFE
│
└── tests/
    ├── unit/                     # 单元测试
    ├── integration/              # 集成测试
    ├── e2e/                      # 端到端测试
    └── fixtures/
        └── demo-app/             # 测试用 demo 页面（正常版+故障版）
```

---

## 七、阶段 0：官方文档调研（先做，不写代码）

### 目标

在 `docs/research/` 下产出 5 份调研文档。每份必须包含：

- 该能力在本项目中的用途
- 推荐 API 及签名
- 最小可运行示例
- 已知坑 / 限制
- 采用决策（采用 / 不采用 + 原因）

### 调研清单

| 文件 | 必须覆盖的主题 |
|------|---------------|
| `mcp.md` | McpServer 构造、registerTool、resource、Sampling（requestSampling）、StdioServerTransport、Lifecycle |
| `playwright.md` | chromium.launch、connectOverCDP、CDPSession、accessibility snapshot、aria snapshot、page.screencast（v1.59+）、page.screenshot |
| `cdp.md` | DOMSnapshot.captureSnapshot、Page.getLayoutMetrics、PerformanceTimeline（LayoutShift）、Log 域、Tracing 域 |
| `rrweb.md` | @rrweb/record 用法、事件类型、**如何通过 Playwright 注入浏览器**（esbuild bundle → addScriptTag）、与 MutationObserver 的关系 |
| `web-observers.md` | MutationObserver（细粒度样式追踪）、document.getAnimations()、PerformanceLongTaskTiming、PerformanceObserver |

> [!NOTE]
> `page.screencast` 已确认为 Playwright v1.59 正式 API。调研时需记录其 `onFrame`、`showActions`、`showChapter` 等方法的详细用法，以及与 `page.screenshot` 的适用场景差异。

### 验收

5 份文档全部完成后方可进入阶段 1。

---

## 八、阶段 1：MCP 最小骨架

### 目标

让 host（Claude Desktop / Cursor 等）能稳定拉起本 MCP，列出 tools/resources。

### 涉及文件

| 文件 | 职责 |
|------|------|
| `src/index.ts` | 入口：实例化 server + transport + connect |
| `src/server/create-server.ts` | `new McpServer(...)` + capabilities 声明 |
| `src/server/register-tools.ts` | 注册 `version`、`status` 两个最小 tool |
| `src/server/register-resources.ts` | 注册 `deltascope://status` resource |
| `src/server/schemas.ts` | 上述 tool 的 Zod schema |
| `src/utils/logger.ts` | pino → stderr |
| `package.json` | scripts: `"start": "tsx src/index.ts"` |
| `tsconfig.json` | strict + ESNext + NodeNext |

### 关键代码模式

```typescript
// src/index.ts 核心结构
import { McpServer, StdioServerTransport } from '@modelcontextprotocol/server';
const server = createServer();
registerTools(server);
registerResources(server);
const transport = new StdioServerTransport();
await server.connect(transport);
```

### 验收

- `npx tsx src/index.ts` 启动无报错
- host 能识别并列出 tools/resources
- `version` tool 返回版本号
- 所有日志走 stderr，stdout 干净

---

## 九、阶段 2：浏览器会话层

### 目标

能启动或附着 Chromium，维护多会话生命周期。

### 涉及文件

| 文件 | 职责 |
|------|------|
| `src/session/session-manager.ts` | 会话 Map 管理，提供 create/attach/list/close |
| `src/session/launch.ts` | isolated 模式：`chromium.launch({ headless })` → context → page |
| `src/session/attach.ts` | attached 模式：`chromium.connectOverCDP(endpointURL)` → 取现有 context/page |
| `src/session/context.ts` | `SessionContext` 类型定义（id, browser, context, page, cdpSession, status） |

### 两种模式

```typescript
// isolated 模式
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext();
const page = await context.newPage();

// attached 模式
const browser = await chromium.connectOverCDP('http://localhost:9222');
const context = browser.contexts()[0];
const page = context.pages()[0];
```

### 注册的 Tools

| Tool 名 | 输入 | 输出 |
|---------|------|------|
| `session_create` | `{ headless?: boolean }` | session_id |
| `session_attach` | `{ endpointURL: string }` | session_id |
| `session_list` | 无 | session 列表 |
| `session_close` | `{ session_id: string }` | 确认 |
| `page_open` | `{ session_id, url }` | page 信息 |
| `page_reload` | `{ session_id }` | 确认 |

### 存储

每个 session 创建时自动建目录：`.deltascope/sessions/<session-id>/`

### 验收

- isolated 模式能启动 Chromium 并打开页面
- attached 模式能附着已有 Chromium
- 会话关闭时浏览器正确释放
- 多会话并存不冲突

---

## 十、阶段 3：页面建图能力

### 目标

让模型先"认识页面"——知道有哪些区域、元素、层级关系。

### 涉及文件

| 文件 | 职责 |
|------|------|
| `src/map/page-map.ts` | `page_map` 主逻辑：合并 accessibility + DOM 数据，输出图谱 |
| `src/map/accessibility-map.ts` | 调用 Playwright accessibility snapshot / aria snapshot |
| `src/map/dom-map.ts` | 调用 CDP `DOMSnapshot.captureSnapshot` 补充布局数据 |
| `src/map/selector-engine.ts` | 多模式选择器：semantic / css / text / relation |

### Tool 1：`page_map`

输入：`{ session_id }`

输出图谱包含：
- `title` / `url` / `viewport`
- `landmarks[]`：页面地标区域（header/nav/main/footer/aside）
- `interactives[]`：按钮、链接、输入框、选择器
- `panels[]`：可见面板（含 rect）
- `scrollContainers[]`：滚动容器
- `overlays[]`：潜在 overlay / modal / drawer（z-index 高的绝对/固定定位元素）
- `ariaTreeSummary`：无障碍树摘要（精简版）
- `selectorHints`：每个关键元素的稳定选择器建议

### Tool 2：`element_search`

输入：`{ session_id, mode, query }`

mode 枚举：
- `semantic`：role + accessible name + regex
- `selector`：CSS selector / data-testid
- `text`：regex 匹配可见文本
- `relation`：以某节点为中心找 parent/child/sibling/overlay

### Tool 3：`element_inspect`

输入：`{ session_id, selector }`

输出：rect / visible / styles / role / name / children / overlays / animations

### 验收

- demo 页面调用 `page_map` 能输出结构化图谱
- `element_search` 各模式均能命中目标
- `element_inspect` 返回准确的当前状态

---

## 十一、阶段 4：聚焦订阅系统

### 目标

让模型只追踪它关心的元素，而非全页全量。本项目区别于通用浏览器 agent 的核心特色。

### 涉及文件

| 文件 | 职责 |
|------|------|
| `src/map/focus-engine.ts` | focus 核心引擎：目标解析、关联扩展、watch 字段管理 |

### 注册的 Tools

| Tool 名 | 输入 | 说明 |
|---------|------|------|
| `focus_set` | `{ session_id, targets[], watch_fields[] }` | 设置聚焦目标（覆盖已有） |
| `focus_add` | `{ session_id, targets[] }` | 追加聚焦目标 |
| `focus_clear` | `{ session_id }` | 清除所有聚焦 |
| `focus_preview` | `{ session_id }` | 预览当前聚焦范围及其关联节点 |

### target 支持格式

```typescript
type FocusTarget =
  | { mode: 'semantic'; role: string; name?: string }
  | { mode: 'selector'; selector: string }
  | { mode: 'text'; pattern: string }
  | { mode: 'relation'; anchor: string; relation: 'parent'|'children'|'siblings'|'overlay' }
```

### watch_fields 枚举

`visibility` / `rect` / `style.display` / `style.visibility` / `style.opacity` / `style.transform` / `style.zIndex` / `style.overflow` / `scroll` / `animation` / `layout_shift` / `longtask` / `console_error`

### 三层注意力机制

| 层级 | 名称 | 始终开启 | 追踪范围 |
|------|------|---------|---------|
| L0 | 全局轻监控 | ✅ | route/viewport change、console error、longtask、layout shift、new overlay |
| L1 | 焦点区域 | focus 后 | focus nodes + 关联节点的 watch_fields |
| L2 | 诊断深挖 | anomaly 后 | 提高采样密度 + 补拍关键帧 + 追加 DOMSnapshot |

### 关联扩展规则

- 目标的父容器（直到 landmark 或 body）
- 相邻布局元素（flex/grid siblings）
- 覆盖层（z-index 高于目标的 position:absolute/fixed 元素）

### 验收

- `focus_set` 后 `focus_preview` 显示目标 + 自动扩展的关联节点
- 后续 timeline 只输出 focus 相关节点的事件

---

## 十二、阶段 5：页面内 Recorder Runtime

### 目标

把轻量采集脚本注入页面，运行期采集动态数据并传回主进程。

### 涉及文件

| 文件 | 职责 |
|------|------|
| `src/runtime/inject/bootstrap.ts` | 注入入口：初始化各子模块 + 建立 bridge |
| `src/runtime/inject/rrweb-recorder.ts` | rrweb record 封装（L0 全量 DOM 增量流） |
| `src/runtime/inject/focus-observer.ts` | L1 聚焦属性追踪（仅追 focus nodes 的计算样式变化） |
| `src/runtime/inject/animations.ts` | `document.getAnimations()` 周期采样 |
| `src/runtime/inject/perf.ts` | PerformanceObserver（longtask / layout-shift） |
| `src/runtime/inject/bridge.ts` | 页面↔主进程通信桥（通过 CDP Runtime.addBinding） |
| `esbuild.inject.mjs` | 构建脚本：将以上 TS 打包为单个 IIFE bundle |

> [!IMPORTANT]
> **rrweb 与 focus-observer 职责分离**：
> - rrweb：负责全量 DOM 快照 + incremental snapshot 流（复用其内置 MutationObserver）
> - focus-observer：**不用 MutationObserver**，而是通过 `getComputedStyle()` 定时轮询 focus nodes 的样式字段（opacity/transform/zIndex 等 rrweb 不直接暴露的计算值）
> - 两者不重叠观测

### 构建流程

```javascript
// esbuild.inject.mjs
import { build } from 'esbuild';
await build({
  entryPoints: ['src/runtime/inject/bootstrap.ts'],
  bundle: true,
  format: 'iife',
  globalName: '__deltaScope',
  outfile: 'dist/inject-bundle.js',
  platform: 'browser',
  target: 'es2020',
});
```

### 注入方式

```typescript
// 主进程侧注入
const bundleCode = fs.readFileSync('dist/inject-bundle.js', 'utf-8');
await page.addScriptTag({ content: bundleCode });
```

### 记录原则

- 页面端只采集 + 打时间戳 + 通过 bridge 传回主进程
- 不在页面端做任何分析
- 分析全部在主进程 timeline compiler 中完成

### 验收

- `npm run build:inject` 能生成 `dist/inject-bundle.js`
- 注入后 rrweb 开始记录事件并通过 bridge 传回
- focus-observer 能正确轮询目标节点的计算样式

---

## 十三、阶段 6：CDP 补充观测层

### 目标

当需要"更准"的结构真相时，通过 CDP 直接获取。

### 涉及文件与职责

| 文件 | CDP 域 | 用途 |
|------|--------|------|
| `src/cdp/session.ts` | — | CDPSession 创建管理：`page.context().newCDPSession(page)` |
| `src/cdp/domsnapshot.ts` | DOMSnapshot | `captureSnapshot`：DOM + layout + style whitelist + bounds |
| `src/cdp/page.ts` | Page | `getLayoutMetrics`：viewport / content size |
| `src/cdp/performance.ts` | PerformanceTimeline | 监听 LayoutShift 及 attribution |
| `src/cdp/log.ts` | Log | 浏览器日志 + console 条目 |
| `src/cdp/trace.ts` | Tracing | 仅 L2 深挖时启用，默认不开 |

### 调用时机

- `page_map` 时：调 `domsnapshot` + `page` 补充布局数据
- `timeline_start` 时：启动 `performance` + `log` 持续监听
- L2 触发时：按需调 `domsnapshot` + 可选 `trace`

### 验收

- `DOMSnapshot.captureSnapshot` 返回完整 DOM + bounds
- `Page.getLayoutMetrics` 返回正确 viewport 尺寸
- PerformanceTimeline 能捕获 LayoutShift 事件

---

## 十四、阶段 7：关键帧与证据层

### 目标

保留人工复查证据，不是让模型看图。

### 涉及文件

| 文件 | 职责 |
|------|------|
| `src/artifacts/keyframes.ts` | 关键帧截图管理（拍摄 + 命名 + 索引） |

### 实现方案

主方案使用 `page.screencast`（Playwright v1.59+），通过 `onFrame` 回调按触发点精确捕获 JPEG 帧：

```typescript
// timeline_start 时启动 screencast
await page.screencast.start({
  onFrame: ({ data }) => {
    // data 是 JPEG Buffer，按触发条件决定是否保存
    if (shouldCaptureKeyframe(currentTrigger)) {
      saveKeyframe(sid, windowId, currentTrigger, data);
    }
  },
  quality: 60,
  size: { width: 1280, height: 800 },
});

// 可选：启用 action 视觉标注（用于人工复查视频）
await page.screencast.showActions();

// timeline_stop 时停止
await page.screencast.stop();
```


### 关键帧触发点

| 触发点 | 说明 |
|--------|------|
| `pre_action` | 动作执行前 |
| `first_change` | 首次显著 DOM 变化 |
| `first_layout_shift` | 首次 layout shift |
| `stable` | 稳定状态达成 |
| `anomaly_high` | anomaly 高置信度命中时 |

### 验收

- 每个 timeline window 至少产出 2 张关键帧（pre_action + stable）
- 关键帧索引可通过 `timeline_get_keyframes` 获取

---

## 十五、阶段 8：时间窗模型

### 目标

所有分析围绕 **Window**（时间窗）进行，不做整页永久流式 dump。

### 涉及文件

| 文件 | 职责 |
|------|------|
| `src/timeline/model.ts` | Window 数据模型 TypeScript 类型定义 |

### Window 生命周期

```
timeline_start → [page_action / 外部事件] → 稳定状态 / 超时 / timeline_stop
```

### Window 内部结构

```typescript
interface TimelineWindow {
  id: string;
  sessionId: string;
  focusId: string | null;
  startTime: number;
  endTime: number | null;
  status: 'recording' | 'compiling' | 'done';
  baseSnapshotRef: string;        // page-map 引用
  rawEvents: RawEvent[];          // 原始采集数据
  semanticEvents: SemanticEvent[];// 编译后的语义事件
  anomalies: Anomaly[];           // 检测到的异常
  keyframeRefs: string[];         // 关键帧文件路径
  summary: string | null;         // deterministic summary
}
```

### 典型时间窗时长

| 场景 | 典型时长 |
|------|---------|
| click 展开面板 | 300ms~1200ms |
| hover tooltip | 100ms~500ms |
| route transition | 800ms~2500ms |
| scroll 观察 | 按区间分段 |

### 注册的 Tools

| Tool 名 | 说明 |
|---------|------|
| `timeline_start` | 开启新 window，开始采集 |
| `page_action` | 在 window 内执行动作（click/hover/type/scroll） |
| `timeline_stop` | 停止采集，触发编译 |
| `timeline_sample` | 不停止，获取当前中间状态 |

### 验收

- `timeline_start` → `page_action` → `timeline_stop` 完整链路可运行
- Window 数据结构完整填充

---

## 十六、阶段 9：语义 Delta 编译器（⭐ 核心）

### 目标

将多源原始采集数据编译为模型可高效消费的语义事件时间线。

### 涉及文件

| 文件 | 职责 |
|------|------|
| `src/timeline/compiler.ts` | 编译器主引擎：输入归一化 → 语义映射 → 合并 → 输出 |
| `src/timeline/delta.ts` | delta 计算与合并规则实现 |

### 输入源

page_map / focus subscription / rrweb events / focus-observer samples / animation samples / perf entries / CDP snapshots / action markers / keyframe refs

### 输出三层

#### Layer 1：raw（不直接给模型）
原始记录，按时间排序存储到 `.deltascope/sessions/<id>/raw/`

#### Layer 2：semantic（模型主消费通道）
统一语义事件类型：

`node_mounted` / `node_unmounted` / `visibility_changed` / `rect_changed` / `style_changed` / `text_changed` / `entered_viewport` / `scroll_changed` / `animation_started` / `animation_progressed` / `animation_finished` / `layout_shift_detected` / `longtask_detected` / `overlay_appeared` / `overlap_detected` / `stable`

#### Layer 3：compact summary（一行式）
示例：`0ms click→18ms panel mounted(hidden)→49ms h:0→82→96ms h:82→184→112ms layout-shift 0.067→246ms anim done→274ms stable`

### 合并规则

- 同节点 50ms 内连续 style 变化 → 合并为一条（取首末值）
- 同一 batch mutation → 合并
- 同一动画推进 → 取关键节点（start/25%/50%/75%/end）
- 非 focus 节点 → 不输出到 semantic layer
- 无变化的 watch_field → 不输出

### 验收

- 一次 click→展开面板的场景，semantic layer 输出 < 20 条事件
- compact summary 是人类可读的一行

---

## 十七、阶段 10：异常分析器

### 目标

基于 semantic events 自动检测 8 类前端动态异常。

### 涉及文件：`src/timeline/anomalies/`

| 文件 | 异常类型 | 检测逻辑举例 |
|------|---------|-------------|
| `visibility.ts` | visibility_anomaly | 元素 mounted 但长时间 opacity=0 或 display:none |
| `geometry.ts` | geometry_anomaly | rect 尺寸为 0 或超出 viewport |
| `stacking.ts` | stacking_anomaly | 焦点元素被高 z-index 元素遮挡 |
| `animation.ts` | animation_mismatch | 动画属性与实际变化不一致 |
| `layout-shift.ts` | layout_instability | CLS > 阈值（0.1），或累积偏移过大 |
| `longtask.ts` | main_thread_jank | 主线程 longtask > 200ms 出现在交互期间 |
| `scroll.ts` | scroll_linked_issue | scroll 后焦点元素意外脱离 viewport |
| `state-mismatch.ts` | state_render_mismatch | 动作后状态预期 vs 实际渲染不一致 |
| `index.ts` | — | 统一调度：遍历所有分析器，汇总结果 |

### 每条 Anomaly 标准输出

```typescript
interface Anomaly {
  type: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  confidence: number;         // 0~1
  title: string;              // 一句话描述
  evidenceEventIds: string[]; // 关联的 semantic event IDs
  details: Record<string, unknown>;
  likelyReason: string;       // 可能原因
  fixHints: string[];         // 工程化修复建议
}
```

### fix_hints 示例

- "检查 `transition-delay` 是否导致动画启动滞后"
- "检查 `overflow: hidden` 是否裁切了子元素"
- "检查绝对定位元素是否挤压了文档流"
- "检查 z-index 和 pointer-events 是否阻挡交互"

### 验收

- 对故障版 demo 页面，至少 6/8 类异常能正确触发
- fix_hints 是有用的工程化建议，非泛泛而谈

---

## 十八、阶段 11：Summary 设计

### 涉及文件

| 文件 | 职责 |
|------|------|
| `src/timeline/summary.ts` | deterministic summary 模板引擎 |
| `src/server/sampling.ts` | sampling summary 封装（可选） |

### A. deterministic summary（必须实现）

模板输入：action + 关键事件 + anomaly list + stable state + timing stats

输出示例：`"点击后面板在 274ms 内稳定展开，期间发生 1 次布局位移(CLS=0.067)，透明度启动晚于高度变化 38ms。"`

### B. host-side reasoning

MCP 不生成 summary，host AI 自行读 semantic JSON 总结。

### C. sampling summary（可选增强）

```typescript
// 仅当 host 支持 Sampling 时
const response = await ctx.mcpReq.requestSampling({
  messages: [{ role: 'user', content: { type: 'text', text: promptWithTimeline } }],
  maxTokens: 200,
});
```

### 验收

- deterministic summary 对每种 demo 场景都能产出合理中文摘要
- sampling summary 在支持的 host 上能正确调用并返回

---

## 十九、阶段 12：Tool 返回格式统一

### MCP 标准返回适配

所有 tool 返回必须符合 `CallToolResult` 结构：

```typescript
// 成功
return {
  content: [{ type: 'text', text: summary }],
  structuredContent: { ok: true, data: {...}, nextHint: '...' },
};

// 失败
return {
  content: [{ type: 'text', text: errorSummary }],
  structuredContent: { ok: false, error: { code, message, retryable } },
  isError: true,
};
```

### 原则

- `content[0].text` = 一句简洁中文总结
- `structuredContent` = 结构化数据（需配合 outputSchema）
- `nextHint` = 面向模型的下一步调用建议
- 不返回无限大的 raw dump
- 原始证据通过 artifact 路径引用暴露

---

## 二十、阶段 13：存储设计

### 涉及文件

| 文件 | 职责 |
|------|------|
| `src/artifacts/store.ts` | 文件系统存储管理：目录创建、读写、索引 |
| `src/artifacts/bundle.ts` | 导出 bundle：打包 timeline + anomalies + keyframes |

### 目录结构

```text
.deltascope/
  sessions/
    <session-id>/
      metadata.json               # 会话元信息
      map/
        page-map.json             # 最新 page_map 输出
      focus/
        current-focus.json        # 当前 focus 配置
      raw/                        # L0 原始数据（NDJSON）
        rrweb.ndjson
        focus-observer.ndjson
        animations.ndjson
        perf.ndjson
        logs.ndjson
      sampled/                    # 按需采样数据
        domsnapshot/              #   CDP DOMSnapshot
        keyframes/                #   关键帧截图（JPEG）
      compiled/                   # 编译输出
        timeline.json             #   语义时间线
        delta.json                #   增量 delta
        anomalies.json            #   异常列表
        summary.json              #   摘要
      exports/                    # 导出
        bundle.json               #   完整 bundle（timeline+anomalies+keyframes）
        replay/                   #   rrweb replay 包（可选，开发期复查用）
```

### 存储规则

- 静态基线（page-map）只存一份，更新时覆盖
- raw 数据按类型分文件，NDJSON 追加写入
- compiled 数据每个 window 一份，按 window_id 索引
- 每条记录必须包含：`timestamp` / `windowId` / `focusId`
- keyframe 文件名格式：`{windowId}_{trigger}_{timestamp}.jpeg`

---

## 二十一、完整 Tools 总表

| 分组 | Tool 名 | 阶段 | 说明 |
|------|---------|------|------|
| 骨架 | `version` | 1 | 返回 DeltaScope 版本 |
| 骨架 | `status` | 1 | 返回服务状态 |
| 会话 | `session_create` | 2 | 启动 isolated Chromium |
| 会话 | `session_attach` | 2 | 附着已有 Chromium |
| 会话 | `session_list` | 2 | 列出活跃会话 |
| 会话 | `session_close` | 2 | 关闭会话并释放资源 |
| 页面 | `page_open` | 2 | 打开 URL |
| 页面 | `page_reload` | 2 | 重载页面 |
| 建图 | `page_map` | 3 | 输出页面结构图谱 |
| 建图 | `element_search` | 3 | 多模式元素搜索 |
| 建图 | `element_inspect` | 3 | 元素详细检查 |
| 聚焦 | `focus_set` | 4 | 设置聚焦目标 |
| 聚焦 | `focus_add` | 4 | 追加聚焦目标 |
| 聚焦 | `focus_clear` | 4 | 清除聚焦 |
| 聚焦 | `focus_preview` | 4 | 预览聚焦范围 |
| 动态 | `timeline_start` | 8 | 开启时间窗 |
| 动态 | `page_action` | 8 | 执行动作（click/hover/type/scroll） |
| 动态 | `timeline_stop` | 8 | 停止采集+触发编译 |
| 动态 | `timeline_sample` | 8 | 获取中间状态 |
| 查询 | `timeline_get_delta` | 9 | 获取语义 delta |
| 查询 | `timeline_get_anomalies` | 10 | 获取异常列表 |
| 查询 | `timeline_get_keyframes` | 7 | 获取关键帧索引 |
| 导出 | `timeline_export_bundle` | 13 | 导出完整 bundle |

**总计：23 个 tools**

---

## 二十二、Resources 总表

| URI 模式 | 说明 |
|---------|------|
| `deltascope://status` | 服务状态 |
| `deltascope://sessions/<id>/page-map` | 会话最新 page-map |
| `deltascope://sessions/<id>/focus` | 会话当前 focus 配置 |
| `deltascope://sessions/<id>/timeline/latest` | 最新 timeline |
| `deltascope://sessions/<id>/anomalies/latest` | 最新异常列表 |
| `deltascope://sessions/<id>/artifacts/index` | artifact 索引 |

---

## 二十三、测试计划

### 单元测试（`tests/unit/`）

| 测试目标 | 覆盖内容 |
|---------|---------|
| selector-engine | semantic / css / text / relation 四种模式解析 |
| focus-engine | 关联扩展规则（parent/sibling/overlay） |
| delta merge | 50ms 合并窗口、batch mutation 合并 |
| summary template | 各种场景的 deterministic summary 输出 |
| anomaly rules | 每类异常的触发阈值与输出格式 |
| schema validation | 所有 Zod schema 正确性 |

### 集成测试（`tests/integration/`）

起一个本地 demo app（`tests/fixtures/demo-app/`），做 10 种典型页面，每种做**正常版 + 故障版**：

| 页面 | 正常行为 | 故障注入 |
|------|---------|---------|
| accordion | 流畅展开/收起 | opacity 滞后、height transition 错误 |
| modal | 弹出/消失正常 | z-index 遮挡、pointer-events 失效 |
| drawer | 侧边滑出/收回 | transform 异常 |
| tabs | 切换内容区 | state/render mismatch |
| toast | 弹出/自动消失 | overflow 裁切 |
| skeleton→content | 骨架屏替换 | layout shift |
| sticky header | 滚动粘顶 | sticky 错位 |
| infinite list | 滚动加载 | longtask 卡顿 |
| route transition | 路由切换 | 切换过程 layout shift |
| overlay/z-index | 多层叠加 | 遮挡顺序错误 |

### e2e 测试（`tests/e2e/`）

从 MCP host 视角跑完整链路：

```
session_create → page_open → page_map → focus_set
→ timeline_start → page_action → timeline_stop
→ timeline_get_delta → timeline_get_anomalies
→ 断言 semantic events 正确 + anomalies 命中
```

---

## 二十四、Definition of Done

满足以下**全部**条件方可视为 v0.1.0 完工：

1. ✅ MCP 以 stdio 模式被 host 稳定拉起
2. ✅ isolated 模式启动 Chromium，会话正常
3. ✅ attached 模式附着现有 Chromium
4. ✅ `page_map` 输出可靠界面图谱
5. ✅ `focus_set` 只追焦点元素及关联区域
6. ✅ base snapshot + delta stream 工作正常
7. ✅ semantic timeline 输出（非原始 event dump）
8. ✅ 8 类异常中至少 6 类能命中典型案例
9. ✅ deterministic summary 可用
10. ✅ sampling summary 在支持的 host 上可用
11. ✅ 关键帧截图可用
12. ✅ bundle 导出可用
13. ✅ demo fixtures（10 页面 × 2 版本）完整
14. ✅ 单元 + 集成 + e2e 测试通过
15. ✅ README + 架构文档 + 测试文档完整
16. ✅ MCP disconnect 时 graceful shutdown（关闭浏览器、停止录制）

---

## 二十五、执行顺序（严格按序，不可跳步）

| 步骤 | 阶段 | 内容 |
|------|------|------|
| 1 | 0 | 初始化仓库 + 目录结构 + 安装依赖 |
| 2 | 0 | 完成 `docs/research/` 五份调研文档 |
| 3 | 1 | MCP stdio 最小骨架（version + status） |
| 4 | 2 | 浏览器会话层（launch + attach） |
| 5 | 3 | 页面建图（page_map + element_search + element_inspect） |
| 6 | 4 | 聚焦订阅（focus_set + focus_add + focus_clear） |
| 7 | 5 | inject runtime + esbuild 构建流程 |
| 8 | 6 | CDP 补充（DOMSnapshot + Page + Perf + Log） |
| 9 | 7 | 关键帧证据层（page.screencast） |
| 10 | 8 | 时间窗模型（timeline_start/stop/sample） |
| 11 | 9 | 语义 delta 编译器（⭐ 核心） |
| 12 | 10 | 异常分析器（8 类） |
| 13 | 11 | deterministic summary |
| 14 | 11 | 可选 sampling summary |
| 15 | 12 | Tool 返回格式统一 + outputSchema |
| 16 | 13 | 存储 + bundle 导出 |
| 17 | — | 编写 demo fixtures（10×2） |
| 18 | — | 编写 unit / integration / e2e 测试 |
| 19 | — | 补完 README + 架构文档 |
| 20 | — | 手工验收 |
| 21 | — | 发布 v0.1.0 |

> [!IMPORTANT]
> **graceful shutdown 约束**：执行者必须在阶段 1 完成后实现 graceful shutdown 机制——当 MCP transport 断开时，自动关闭所有活跃浏览器实例、停止所有录制、flush 所有未写入的 NDJSON 数据。

---

*计划完整。共 25 个章节，覆盖从调研到发布的完整链路。*
