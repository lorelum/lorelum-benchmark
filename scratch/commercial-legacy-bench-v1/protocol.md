# `commercial-legacy-bench-v1` 执行与验收协议

1. **完整仓库基线**：4 道题均在 `vendure-ecommerce/vendure` 与 `calcom/cal.com` 对应 PR 合并前精确 `parent_sha` 完整检出，禁止裁剪仓库文件。同仓两题可在 Stage 0 共享模板依赖（`vendure` 模板服务 `clb-01/02`，`calcom` 模板服务 `clb-03/04`），每个槽位使用独立可写副本。
2. **隐藏区隔离**：`private/`、`specs/`、`task.json` 与 `dsh-cloud-setup-guide.md` 绝不复制进入任何模型工作区或上下文。
3. **五组公平对照**：5 组（A Native `dsh` / B Official Lorelum / C `obra/superpowers` / D `addyosmani/agent-skills` / E `mattpocock/skills` 精选 6 个）共用同一 `@deepseek-ai/dsh@0.3.0-rc.3` 二进制、`deepseek-v4.1-flash` 模型、禁网 overlay、外层 `bwrap --unshare-all` 隔离与重试策略。
4. **独立盲评验收**：
   - 模型完成后，先在槽位工作区运行 `pre_grade_build_cmd`（Vendure 题重建 `packages/core`）和 `baseline_test_cmd` 记录回归测试；
   - 再将 `private_acceptance_src` 拷贝至 `private_acceptance_dest_rel` 运行 `private_acceptance_cmd` 记录独立私有验收；
   - **禁止**在私有验收前修改模型产出代码，**禁止**向私有结果仓推送原始 `dsh-events.ndjson`、凭据、自定义 URL 或 `node_modules/`。
5. **脱敏回传**：仅推送每槽的 `grade.json`、`workspace.diff`、`final-message.md`、`metrics.json`，以及 Arm B 的 `lore-trace.json` 和 Arm C/D/E 的 `skill-trace.json` 至 `Starduet/lorelum-eval-results` 分支 `runs/commercial-legacy-bench-v1/<run-id>`。
