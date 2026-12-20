# Environments（运行环境）

环境 manifest 固定模型、Agent runtime、Bun 版本、依赖 lockfile、sandbox 策略和相关
服务版本。运行时或依赖发生变化时，必须创建新的环境版本，以保证历史运行仍可复现。

Pi v2 从 `environments/<id>/v<version>/environment.yaml` 解析环境，并要求其中的 Agent
runtime、模型和 sandbox policy 与请求一致。容器与沙箱运行时依赖已独立至 `runtime/pi/package.json`
与 `runtime/pi/bun.lock`，与仓库根目录的开发期工具链（`@types/bun`、`oxlint`、`oxfmt`）解耦。

- `formal-pi-deepseek-v4-pro/v5`、`local-pi/v6`、`local-wsl-pi/v6` 与 `autonomous-pack/v3` 为当前活跃环境，
  固定 Bun `1.4.4`、Node `26.13.0`、Pi `1.5.0` 与 `runtime/pi/bun.lock`；其中 `formal-pi-deepseek-v4-pro/v5`
  固定经 run `50484314034` 发布的 `runtime/pi/` 镜像 digest。
- 自主 Pack 容器入口脚本与离线预检脚本位于 [`runtime/autonomous-pack/`](../runtime/autonomous-pack/)。
- 已有正式运行记录的环境版本不可修改；运行时或依赖变化时须递增版本号创建新目录。

## 重建和检查当前运行时

在安装 Bun `1.4.4`、Node `26.13.0` 后，于仓库根目录执行：

```sh
bun install --frozen-lockfile
bun run check:runtime
bun run validate
```

本地容器按 `Dockerfile.formal-pi` 构建为 `lorelum-formal-pi:local`，然后设置
`LORELUM_LOCAL_EXPERIMENT=1` 执行 `bun run test:local-sandbox`；该检查不替代正式环境的
代理与网络隔离验收。正式镜像凭 digest 拉取及正式 sandbox 前置条件见
[`docs/FORMAL_SANDBOX.md`](../docs/FORMAL_SANDBOX.md)。
