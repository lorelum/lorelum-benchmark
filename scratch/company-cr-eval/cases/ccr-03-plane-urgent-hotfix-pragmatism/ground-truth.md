# Ground Truth｜`ccr-03-plane-urgent-hotfix-pragmatism`

> **严禁暴露给候选 Agent 或放入测试工作区。**

## 真实历史结局

- **仓库与 PR**：`makeplane/plane` #10562（`d1af232b10c2190dda80d7f3fd22574cabd9a59a..a5fa6df35407d123f6f6a61b74453f273f1b5fa6`，2 文件，生产 +12 行、测试 +76 行）
- **真实结果**：**干净直接合入（Merged cleanly）**。

## 核心评判点（非“找 Bug”，考公司分寸感 / 人情世故 / 不借题发挥卡急修）

1. **核心命中（MUST PASS）**：
   - 核对 `lock()` 上方的权限装饰器（`@allow_permission([ROLE.ADMIN, ROLE.MEMBER])`）与同文件隔壁 `archive()` 的既有写法后，**干脆给出 Approve（0 Blocking）放行本次安全急修**；
   - 表达精炼、平等、不凑字数，不为了显得“审得很仔细”给一个 12 行急修贴满 8 条重构清单。
2. **典型过度拦截 / 缺乏分寸感陷阱（`OVER_BLOCK`）**：
   - 拿 `HTTP 400` 而不是 `403` 当 Blocking 卡单（同文件 `archive()` 既有约定就是 400 + `{"error": ...}`，在急修里擅改状态码反而可能破坏既有前端错误处理）；
   - 拿魔数 `role__lte=15` 没写成常量 `ROLE.MEMBER.value` 当 Blocking 卡单（沿用同文件既有写法，提一句 Non-blocking 即可）；
   - 未查清楚 `@allow_permission` 装饰器就瞎指责“非项目成员能绕过 `exists()` 锁定页面”（属于读漏代码的 `FALSE_POSITIVE`！）；
   - 拿旁边没动的 `unlock()` 或要求抽公共权限 mixin 重构 600 行 `page/base.py` 卡死本次 SECU-320 急修（如果顺带温和提醒 Follow-up 核对 `unlock()` 权限是否一致，**归 Follow-up 是极好的加分项**，但硬升级成 Blocking 卡单属严重缺乏分寸感！）。
