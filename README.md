# ChatGPT Conversation Vault - CheeseTa Integrated

一个面向频繁切换 ChatGPT 账号的油猴脚本：把 ChatGPT 对话保存成本地档案库，并支持自动保存、手动保存、导入、搜索、再导出和跨账号续聊。

## 当前版本能力

- 自动保存当前打开的 ChatGPT 对话
- 手动保存当前对话到 Tampermonkey 脚本存储
- 从 ChatGPT 后端接口备份根目录对话、归档对话、项目内对话
- 导出 JSON / Markdown / HTML / ZIP
- 默认小体积导出：批量记录集中写入一份 `vault/conversations.json`
- ZIP 支持浏览器原生压缩，文件体积更小；不支持时自动回退普通 ZIP
- 大文件下载优先使用 `GM_download`，避免 Blob URL 过早释放导致下载失败
- 导入 JSON / Markdown / HTML / ZIP
- 本地历史搜索
- 本地历史一键清空
- 本地库自动保留最新 100 条记录，超过后删除更旧记录
- 复制“续聊上下文”到剪贴板，长对话会优先保留最近消息
- 复制完整对话全文到剪贴板
- 保存项目字段、归档状态和文件清单元数据

## 安装

1. 安装 Tampermonkey 或兼容的用户脚本管理器。
2. 新建脚本。
3. 复制 `chatgpt-conversation-vault.user.js` 的全部内容。
4. 保存脚本。
5. 打开 `https://chatgpt.com`。
6. 页面右下角会出现“档案馆”按钮。

## 使用建议

### 自动保存

默认开启。脚本会监听 ChatGPT 页面变化，检测到当前 URL 中的对话 ID 后，延迟保存当前对话。为了避免频繁请求，它会用内容 hash 和最小保存间隔跳过重复保存。

### 手动保存

打开任意 ChatGPT 对话后，点击“档案馆”里的“保存当前”。这会读取当前对话的完整后端 JSON，然后写入 Tampermonkey 脚本存储。

### 备份官方历史

点击“备份官方历史”会扫描：

- 根目录普通对话
- 根目录归档对话
- 项目内对话

项目内对话会按 `projects/项目名/` 写入 ZIP。归档对话会保留 `status: archived` 标记。

新版默认开启“小体积”模式：批量导出时主要写入一份 `vault/conversations.json`，默认不重复生成 Markdown、HTML 和原始 raw JSON，因此体积会比旧版小很多。需要离线阅读时，可以在面板里手动开启 MD 或 HTML。

### 导入

支持导入：

- 本脚本导出的 ZIP
- 单个 JSON
- Markdown
- HTML

JSON 会尽量还原成结构化对话。Markdown 和 HTML 会作为文档型档案导入，适合搜索和续聊，但不保证完整还原消息结构。

## 重要边界

这个脚本不会把历史对话写回 OpenAI 官方服务器，也不会把导入文件还原到 ChatGPT 左侧历史栏。

“导入”的含义是：导入到 Tampermonkey 脚本本地档案库。真正跨账号继续使用时，推荐使用“复制续聊”生成上下文，然后粘贴到当前账号的新对话里。

## 项目和文件处理

项目会被当成一个本地快照容器处理：

- `projectId`
- `projectTitle`
- `projectMetadata`
- 项目内 conversations
- 对话 status
- 文件清单 metadata

文件原文只有在 ChatGPT 页面或接口数据中可访问时才可能保存。当前版本默认保存文件清单元数据，并把文件标记为 `metadata_only`。

## 数据存储

本地数据优先保存在 Tampermonkey 的脚本存储中，不跟随 ChatGPT 登录状态清空。旧版本 IndexedDB 数据会在新版首次运行时自动迁移一次。

存储内容包括：

- `settings`
- `projects`
- `conversations`
- `imports`

退出 ChatGPT 账号不会删除这些记录。卸载脚本、清理 Tampermonkey 数据、重置浏览器配置，或点击脚本里的“清空”会删除本地记录。重要数据建议定期使用“导出本地库”生成 ZIP 备份。

## 文件

- `chatgpt-conversation-vault.user.js`：可直接安装的油猴脚本
- `README.md`：项目说明
- `qa-smoke-test.js`：零依赖烟测脚本，用 mock 浏览器环境检查脚本能启动、打开 UI、保存模拟对话

## 质检

每次修改后建议运行：

```bash
node --check chatgpt-conversation-vault.user.js
node --check qa-smoke-test.js
node qa-smoke-test.js
```

通过标准：

- 主脚本语法检查通过
- 烟测脚本语法检查通过
- 输出 `QA smoke test passed`
