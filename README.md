# PTOAS 后端交互式架构与 Op 参考手册

**PTOAS（`cann/pto-as` v0.80）** 公开交互式文档站，提供 **Ascend EmitC** 与 **Ascend VPTO** 两套独立完整交互页面，所有页面左侧栏顶部均支持一键切换，并跨页同步浅色/深色主题：

- **总览入口页**：https://hecrereed.github.io/ptoas-guide/
- **Ascend EmitC Backend（独立页 · 118 Ops）**：https://hecrereed.github.io/ptoas-guide/ascend/
  - 昇腾 A2/A3（220x）与 A5（351x）独立架构动图、交互式 Physical vs Valid Shape 32B 对齐演示、PlanMemory 复用与双缓冲、4 模式 InsertSync / Unit Flag / A5 32-Slot BufID / 跨核同步、A5 MXFP8/4 与多卡 Comm、118 个逐 Op 实时动图、IR ⇄ pto-isa C++ 双向实验室
  - 直达示例：[`#op-tmov`](https://hecrereed.github.io/ptoas-guide/ascend/#op-tmov) · [`#op-tquant.mx`](https://hecrereed.github.io/ptoas-guide/ascend/#op-tquant.mx) · [`#op-comm.tput_async_gather`](https://hecrereed.github.io/ptoas-guide/ascend/#op-comm.tput_async_gather)
- **Ascend VPTO Backend（独立页 · 50 Ops）**：https://hecrereed.github.io/ptoas-guide/vpto/
  - A5 VReg / A3 UB / Mixed Fatobj 管线、ExpandTileOp/TileLib/SoftOps、VMI 四大物理布局映射器、VPTOScheduler 交错与 32-VReg 压力曲线/Bounded Remat、50 个 VMI/VPTO/UB/SIMT 逐 Op 实时动图、VMI ⇄ VPTO 双向实验室
  - 直达示例：[`#op-vmi.ensure_layout`](https://hecrereed.github.io/ptoas-guide/vpto/#op-vmi.ensure_layout) · [`#op-vpto.mte_l0c_gm`](https://hecrereed.github.io/ptoas-guide/vpto/#op-vpto.mte_l0c_gm) · [`#op-ub.vadd`](https://hecrereed.github.io/ptoas-guide/vpto/#op-ub.vadd)
- **Linx Backend（独立私密站 🔒）**：由独立私有仓库托管并通过 Cloudflare Access 鉴权访问；本站不托管 Linx 文档内容，仅提供外链跳转入口（链接配置在 `js/page-common.js` 的 `LINX_PRIVATE_SITE_URL`）。

## 本地预览

```bash
python3 -m http.server 8080
# 打开 http://localhost:8080/
```
