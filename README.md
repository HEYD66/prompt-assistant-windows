# 提示词小助手

面向 Windows 10/11 x64 的离线提示词资料库，用于整理 AI 生图与生视频提示词、参考图片和参考视频。

## 主要功能

- 生图、生视频两套结构化参数
- 图片与视频预览，多媒体排序和封面设置
- 标题、提示词、分类、标签、平台和收藏检索
- SQLite FTS5 全文搜索、分页加载和虚拟化总览
- 总览顶部标签页筛选，创建素材时选择或新增标签
- 素材库默认总览，点击封面进入可编辑详情并一键返回
- OpenAI 兼容接口中英互译、翻译缓存和图片反推提示词
- 图片双击全屏、鼠标焦点缩放、复制和拖出原始媒体
- 深色、浅色和跟随系统主题
- 自动保存、条目导出、完整 ZIP 备份与恢复
- 复制提示词并打开所选 AI 平台

## 便携使用

最终程序位于 `release/提示词小助手-1.2.0-win-x64.exe`。程序免安装，首次运行会在 EXE 同级创建：

```text
提示词小助手数据/
  library.sqlite
  media/
  thumbnails/
  backups/
  runtime/
```

移动到 U 盘或另一台电脑时，请同时移动 EXE 和 `提示词小助手数据` 文件夹。应用不使用云同步。只有主动使用翻译或图片识别功能时，对应提示词或图片才会发送到用户在设置中配置的 OpenAI 兼容服务。

当前本地构建未使用商业代码签名证书。Windows SmartScreen 首次运行时可能显示未知发布者提示，这是便携版未签名造成的，并不表示应用需要安装或联网。

## 支持格式

- 图片：JPG、JPEG、PNG、WebP、GIF、AVIF
- 视频：MP4（建议 H.264/AAC）、WebM

应用不包含媒体转码器。无法由 Chromium 解码的视频会显示加载错误，但不会影响提示词内容。

## 开发命令

```powershell
pnpm install
pnpm dev
pnpm typecheck
pnpm test
pnpm build
pnpm test:e2e
pnpm package
```

工程由 Electron、React、TypeScript、Vite 和 Node 内置 SQLite 从零构建，所有项目文件均位于当前目录。

## 数据与隐私

- API Key 仅保存在本机便携数据目录的设置数据库中，不写入源码仓库。
- 原始媒体按 SHA-256 去重保存，缩略图在本地生成并缓存。
- Git 已忽略便携数据目录、SQLite 数据库、构建产物和本地临时文件。
