# AI 芯片与编译器架构文档总目录（`ptoas-guide`）

在线总目录：https://hecrereed.github.io/ptoas-guide/

本站围绕 **昇腾（Ascend）**、**WSE**、**Agentic Chip Design** 三大方向组织文档入口，所有页面左侧栏顶部均支持一键切换并跨页同步浅色/深色主题：

## 01 · 昇腾（Ascend）

- **Ascend A3（220x · EmitC）**：https://hecrereed.github.io/ptoas-guide/ascend/#sec-a3
- **Ascend A5（351x · EmitC）**：https://hecrereed.github.io/ptoas-guide/ascend/#sec-a5
  - 完整 Ascend EmitC 手册（118 Ops）：https://hecrereed.github.io/ptoas-guide/ascend/
  - 覆盖 A2/A3 与 A5 架构动图、32B 对齐、PlanMemory、InsertSync / Unit Flag / A5 32-Slot BufID、MXFP8/4、多卡 Comm、118 个逐 Op 实时动图与 IR ⇄ `pto-isa` C++ 双向实验室
- **Ascend VPTO 原生后端（50 Ops）**：https://hecrereed.github.io/ptoas-guide/vpto/
  - 覆盖 A5 VReg / A3 UB / Mixed Fatobj 管线、ExpandTileOp/TileLib/SoftOps、VMI 四大布局映射、VPTOScheduler 与 32-VReg Bounded Remat、50 个逐 Op 实时动图

## 02 · WSE（🔒 全方向独立私有托管）

本公开站不托管任何 WSE 相关文档内容，仅提供受权限保护的外链入口（链接配置在 `js/page-common.js`）：

- **PTOAS Linx Backend（独立私密站 🔒）**：https://linx-ptoas-guide.pages.dev/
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
