# AI 芯片与编译器架构文档

在线访问：https://hecrereed.github.io/ptoas-guide/

## 参与修改

可以直接把页面网址和修改要求交给自己的编程助手。网页上的铅笔图标打开 GitHub 编辑器，旁边的复制图标会带上源码位置。Op 链接还会保留当前 A3 / A5 视图。

```bash
# Node.js 18+，无需安装依赖。也可以直接查 tload、UB 或文档名。
node tools/guide.mjs find 'https://hecrereed.github.io/ptoas-guide/ascend/?arch=a3#op-tload'
node tools/guide.mjs check
```

正文、动图、交互都可以直接提交到 `main`，由 GitHub 校验每位贡献者自己的仓库写权限。提交后先用 `node tools/guide.mjs publish --dry-run` 核对，再用 `node tools/guide.mjs publish` 发布。没有写权限可保留本地补丁。详见[协作说明](AGENTS.md)。

## 网站内容

本站围绕 **昇腾（Ascend）**、**WSE**、**Agentic Chip Design** 三大方向组织文档入口，所有页面左侧栏顶部均支持一键切换并跨页同步浅色/深色主题：

## 01 · 昇腾（Ascend）

- **Ascend A3（EmitC）**：https://hecrereed.github.io/ptoas-guide/ascend/#sec-a3
- **Ascend A5（EmitC）**：https://hecrereed.github.io/ptoas-guide/ascend/#sec-a5
  - 完整 Ascend EmitC 手册（118 Ops）：https://hecrereed.github.io/ptoas-guide/ascend/
  - 覆盖 A2/A3 与 A5 架构动图、32B 对齐、PlanMemory、InsertSync / Unit Flag / A5 32-Slot BufID、MXFP8/4、多卡 Comm、118 个逐 Op 实时动图与 IR ⇄ `pto-isa` C++ 双向实验室
- **Ascend VPTO（待更新）**：https://hecrereed.github.io/ptoas-guide/vpto/
  - 当前页面标记为待更新，后续整理完成后重新发布

## 02 · WSE（🔒 全方向独立私有托管）

本公开站不托管任何 WSE 相关文档内容，仅提供受权限保护的外链入口（链接配置在 `js/page-common.js`）：

- **Linx Backend（独立私密站 🔒）**：https://linx-ptoas-guide.pages.dev/
- **pyCircuit（独立私密站 🔒）**：https://linx-ptoas-guide.pages.dev/pycircuit/
  - 两者同属私有仓库 `HecreReed/linx-ptoas-guide`，统一通过 Cloudflare Pages + GitHub OAuth 权限校验访问

## 03 · Agentic Chip Design

- **Agentic Chip Design（暂时入口）**：https://hecrereed.github.io/ptoas-guide/agentic-chip-design/
  - 专题暂时入口页面，后续内容待持续补充

## 本地预览

```bash
python3 -m http.server 8080
# 打开 http://localhost:8080/
```
