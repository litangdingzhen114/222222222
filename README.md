# 麦秆画创作工坊 · Straw Studio 多 Agent + ComfyUI 全栈工作台

面向麦秆画电商业务的现代化全栈多 Agent 创作工作台（在线生产站点：[https://www.hailin.store/](https://www.hailin.store/)）：

- **前端架构**：React 19 + TypeScript + Vite 6 + Tailwind CSS v4 + Zustand + `motion`（跨列弹簧飞卡、实时光流与微动效）+ `@xyflow/react`（React Flow 交互式 Orca DAG 编排画布 & ComfyUI 节点连线画布）。
- **全端真响应式**：原生适配桌面端（`≥1280px` 五列看板 + 4 并行监视窗）、平板端（`768–1279px` 抽屉侧栏 + 横滑吸附看板 + 2×2 窗口）与移动端（`<768px` 底部 Tab 栏 + 五阶段分段切换 + 全屏 Bottom Sheet 抽屉），零 `transform: scale()` 缩放。
- **统一 Hono + Zod 后端**：同一份 TypeScript Hono 路由同时支持：
  - **本地完整模式**（`@hono/node-server` 监听 `127.0.0.1:63185`）：对接本机独立 ComfyUI v0.50.0（`http://127.0.0.1:8188`）+ FFmpeg 9:16 竖屏 MP4 导出 + SSE 实时推送 + `data/state.json` 持久化；
  - **Vercel 云端模式**（`api/index.ts` Serverless Function）：内置 Cloud Sharp 五条真实工作流 + 自动打包中文字体 `LXGWWenKaiLite` + 纯 JS UTF-8 ZIP 导出 + 可选远程 `COMFY_URL` 桥接。
- **英文原版对照**：访问 `/reference.html` 可查看保留的原版 Software Factory 交互对照页。

## 快速启动（本地开发与生产）

```bash
# 安装依赖
npm install

# 1. 启动本地 ComfyUI 服务（独立目录 ~/.local/share/straw-studio）
npm run comfy

# 2. 开发模式（并行启动 Vite 热更新 + 本地 Hono 后端）
npm run dev

# 或：构建前端并启动本地生产服务（默认 http://127.0.0.1:63185）
npm run build && npm start
```

> 若启动 `npm start` 时本机 ComfyUI 尚未运行，可在工作台「引擎与编排设置」内点击一键启动本地 ComfyUI。

## 协作现场

从看板的「协作现场」进入。桌面端可用顶部视图按钮，移动端可点底部「协作」。

- [矢量共绘](http://127.0.0.1:63185/?view=crew&demo=1&paint=1&wide=1) 用《鹤舞朝阳》的构图演示从结构起稿到色块、羽片和材质的生成过程。七个图层各自执行预编排的 SVG 路径操作。计数包括会隐去的辅助线与草图。操作记录显示演示引擎实际创建的图元，与生产队列和 ComfyUI 的执行记录相互独立。
- 点路径或图层可锁定局部视图，再点同一图层或按 Esc 解除。左侧工具可平移、缩放和检查轮廓。导出 SVG 会生成当前可见图层的完整矢量成稿，排除辅助线、选框和光标。开启减少动态效果时默认显示静态成稿。
- [实时任务](http://127.0.0.1:63185/?view=crew) 跟随当前任务和 DAG 依赖，显示分配、素材交接、质检、退回与采用。点动态记录可打开任务。各窗口显示当前节点和进度，光标是操作示意。动态仅保留本次页面会话最近 64 条，刷新后从任务状态恢复。
- [协作演示](http://127.0.0.1:63185/?view=crew&demo=1) 用《鹤舞朝阳》样片自动展示分工和素材交接。演示的分工、返工意见和审核均为脚本，不提交生成或审核请求。
- 拖原作或工位的边框可单独调整宽、高，拖右下角斜纹可同时调整两者。其他工位会让出空间并保持可见。聚焦斜纹后可用方向键微调，按住 Shift 加大步长。
- 双击斜纹取消该框的尺寸设置，点顶部「还原工位布局」恢复当前布局。浏览器分别记住两列和四列的设置，实时任务和演示共用。
- [大屏跟拍演示](http://127.0.0.1:63185/?view=crew&demo=1&follow=1&wide=1) 在原位高亮当前工位和连线。开启实时跟拍会跟随实际交接。所有工位始终同屏，切换演示与实时会保留大屏和跟拍设置。
- 点原作或工位可在右侧查看详情，窄屏和大屏模式下详情在画布下方。按左右方向键换工位，按 Esc 关闭详情。详情中的作品可单独缩放至 4 倍，质检时可分别查看原作和送检图。
- 页面顶部的调度、审核、新建仍操作真实任务。开始执行新任务时，演示会切回实时视图。开启系统减少动态效果时，演示显示并行制作的静态画面。

### 执行台和素材依赖

- 在协作画布底部点「执行队列」查看制作进度、执行耗时与保真度。选择一行可锁定工位与任务。拖动执行台上边缘调整高度，双击分隔线还原，右侧箭头收起面板。
- 宽屏时节点图在队列右侧。窄屏点任务行或「节点」查看。悬停节点显示算子、缓存与耗时，点击可锁定，点击上游或下游编号切换任务。实时任务的「任务详情」可打开完整工作流。
- 打开「依赖」显示工位间的素材流向。橙色虚线表示有前置阻塞，演示中灰色虚线表示素材尚未传递。选择任务可只查看相关连线。相同工位间多项依赖合并显示，同一工位内部依赖可在执行台查看。
- 「异常」汇总前置阻塞、失败、返工和质检未通过的任务。可以沿前置任务编号查找原因。检查操作本身不会触发执行、重试或审核。
- 「交接日志」按最新事件在前排列，仅显示本次页面会话的交接记录。演示中的 D01 至 D04 与节点图由样例脚本驱动，不使用真实任务 ID 或引擎耗时。本地任务完成后按需读取 ComfyUI 工作流，只有执行记录时保留独立节点，不推断连线。

## 测试与构建

```bash
# 运行共享契约、DAG 防环、Graph 布局、引擎、Hono Local / Vercel Cloud API 与实机 ComfyUI 测试
npm test

# TypeScript 类型检查 + CJK 字体校验 + Vite 生产打包
npm run build
```

## 目录结构

- `src/shared/` — 前后端共享领域类型（`types.ts`）、业务常量（`constants.ts`）、Zod 校验（`schemas.ts`）与 DFS 防环/拓扑算法（`dag.ts`）
- `src/server/` — 统一 Hono App（`app.ts`）、本地 Node 入口（`local-entry.ts`）、Orca DAG 调度器（`orchestrator.ts`）、ComfyUI 客户端（`comfy-client.ts`）、本地 5 工作流（`workflows.ts`）、Vercel 云端 Sharp 引擎（`cloud-engine.ts`）、画芯保真与排版引擎（`assets.ts`）、纯 JS UTF-8 PKZIP 构建器（`zip.ts`）
- `src/client/` — React 19 + Tailwind v4 + Motion 响应式界面、Zustand 状态机（兼容 SSE 与 IndexedDB）、React Flow `OrcaDagView` & `ComfyNodeGraph`
- `api/index.ts` — Vercel Serverless Web Fetch 入口（自动还原 `?__path=` 重写）
- `public/reference.html` & `public/reference/` — 原版英文 Software Factory 对照页与静态资产
- `public/assets/samples/` — 预渲染的 5 套真实 ComfyUI + FFmpeg 样片（含 9:16 竖屏 `sample-1004.mp4`）
- `scripts/` — 本地 ComfyUI 管理脚本（`setup-comfy.sh`、`comfy.sh`）与构建期中文字体校验脚本（`ensure-fonts.mjs`）
