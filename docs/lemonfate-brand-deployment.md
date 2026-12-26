# Lemonfate 品牌构建部署与回滚

本指南适用于 Lemonfate 团队维护的 `brand-v1.4.1-r1`。上游业务代码固定于
Metapi v1.4.1（提交 `61fb5ab9a9083d1b7d07f5dc68f0103416dda1a4`，运行环境升级至 Node.js 26 LTS），Docker 镜像固定为：

```text
maocat823/lemonfate-metapi:brand-v1.4.1-r1
```

不要在生产 Compose 中使用 `latest-brand`。该可变标签只用于查看最新品牌构建。

## 当前构建要点

- 上游已升级至 `v1.4.1` 并要求 **Node.js 26 LTS**；从 `1.4.0`（Node 25）升级必须重建 Docker 容器，不能走应用内升级。
- 数据库迁移保持 `0031..0033` 品牌迁移不变，并将上游 `v1.4.1` 的 5 个增量迁移重编号顺延为
  `0034_past_masque`、`0035_mushy_lilith`、`0036_even_genesis`、`0037_equal_elektra`、
  `0038_proxy_video_task_owner`（共 39 条迁移记录），兼容线上 `brand-v1.4.0-r5` 数据库 floor。
- `v1.4.1` 默认开启鉴权失败限流（管理 API 60/min、代理 API 120/min），未配置 `TRUSTED_PROXIES` 时忽略 `X-Forwarded-For`。
  经由 Caddy（`172.18.0.1`）与 Cloudflare 反向代理时，建议在 `/metapi/.env` 按实际反代网段配置 `TRUSTED_PROXIES`，避免所有客户端共享同一限流来源 IP。
- 更新中心仍为只读：`PUT /api/update-center/config`、`POST /api/update-center/check`、
  `POST /api/update-center/deploy`、`POST /api/update-center/rollback` 均返回
  `409 BRAND_BUILD_READ_ONLY`。
- 更新检测源为 `Lemonfate-Team/metapi` 的 GitHub Releases。`GET /api/update-center/status`
  即使更新中心配置为禁用，也会执行一次只读检测，不再返回官方仓库遗留的旧缓存；当前
  仓库没有 GitHub Release 时 `latestRelease` 为 `null`。
- r2 已包含 Dubias 模型指纹验证功能和 `0031` 数据库迁移；r3 修复了只读检测缓存刷新问题。
- r4 新增 Dubias 模型指纹设置中心与 `0032_fingerprint_settings_center` 增量数据库迁移
  （为 `fingerprint_targets` 新增 `enabled`、`sample_count_override`、`timeout_ms_override`、
  `confidence_threshold_override`、`alert_streak_override`、`note` 列）；告警改为仅站内持久化展示。
- r5 新增 Dubias 检测策略扩展与 `0033_fingerprint_protocol_strategy` 增量数据库迁移
  （为 `fingerprint_targets` 新增 `api_protocol_override`、`reasoning_effort_override`、
  `service_tier_override`、`stream_override`、`parallel_override`、`relaxed_mode_override` 列），
  支持接口协议（自动/Chat Completions/Responses/Messages/Gemini API）、推理强度、服务等级、
  流式输出、并行请求与宽松模式。
- 自 r2 起，容器入口 `docker-runner.mjs` 会在同版本品牌构建变化时自动备份当前
  runtime release 到 `/metapi/runtime/release-backups/`，再从镜像内 `/app/bootstrap`
  重新引导。用户数据 `/metapi/data` 不受影响；升级前仍应先做数据库一致性快照。

## 发布前检查

1. 在 GitHub Actions 运行 `Lemonfate Brand Build`，确认资源、类型检查、测试、
   Web/Server 构建、amd64 OCI 归档和容器 smoke test 全部通过。
2. 下载 `lemonfate-metapi-brand-<sha>-amd64` artifact 到本机。
3. 完成 1440px/375px、中英文、明暗主题、键盘焦点和更新中心只读行为验收。
4. 只有验收通过后才创建带注释 tag `brand-v1.4.1-r1`，由 tag 工作流等待
   `validate` 通过后推送 `maocat823/lemonfate-metapi:brand-v1.4.1-r1` 与
   `:latest-brand`。

## GitHub Actions Secret

在 `Lemonfate-Team/metapi` 仓库设置：

| Secret | 用途 |
| --- | --- |
| `DOCKERHUB_USERNAME` | `maocat823` |
| `DOCKERHUB_TOKEN` | 仅限 `maocat823/lemonfate-metapi` 读写的 Docker Hub PAT |

不要把 token 写入 README、Compose、workflow、镜像、日志或聊天记录。发布后立即撤销
已经泄露的旧 PAT，并在下一次镜像发布前换成新的 token。

## 生产蓝绿验证

生产目录保持 `/metapi`。仓库提供
`docker/docker-compose.lemonfate.yml` 作为生产模板，复制到 `/metapi/docker-compose.yml`
前先备份现有文件。验证前执行：

```bash
cd /metapi
cp docker-compose.yml docker-compose.yml.brand-v1.4.1-r1.bak
sudo docker inspect metapi-metapi-1 --format '{{.Image}}' | tee /tmp/metapi-current.digest
mkdir -p /home/vpsadmin/lemonfate-141-backup
# 宿主机无 sqlite3 CLI 时使用 python3 sqlite3 backup API 生成一致性快照
sudo python3 -c "import sqlite3; src=sqlite3.connect('/metapi/data/hub.db'); dst=sqlite3.connect('/home/vpsadmin/lemonfate-141-backup/hub-pre-141.db'); src.backup(dst); dst.close(); src.close()"
sed -n '1,3p' /metapi/runtime/current/lemonfate-brand.json
```

将 OCI tar 传到 VPS 后先加载，再启动只监听本机的 4001：

```bash
sudo docker load -i /tmp/lemonfate-metapi-brand.tar
```

从 `/metapi/.env` 读取管理员令牌时，让 root shell 在一条受控命令里直接读取并启动测试容器，
不要打印、复制到聊天或写入测试 Compose：

```bash
sudo -n bash -c '
  set -euo pipefail
  set -a
  source /metapi/.env
  set +a
  docker rm -f lemonfate-brand-validation >/dev/null 2>&1 || true
  docker run -d --name lemonfate-brand-validation \
    -p 127.0.0.1:4001:4000 \
    -e AUTH_TOKEN="$AUTH_TOKEN" \
    -e PROXY_TOKEN="$PROXY_TOKEN" \
    -e UPDATE_CENTER_RUNTIME_PERSISTENT=true \
    -v /tmp/lemonfate-brand-validation/data:/app/data \
    -v /tmp/lemonfate-brand-validation/runtime:/app/runtime \
    maocat823/lemonfate-metapi:brand-v1.4.1-r1 >/dev/null
'
```

用 SSH 转发访问 `http://127.0.0.1:4001`，检查 `/healthz` 必须为 `version: "1.4.1"`。

## 生产切换

视觉、数据库迁移和 HTTP 验收通过后，安装固定版本 Compose 模板并切换到品牌镜像：

```bash
cd /metapi
sudo install -m 0644 /home/vpsadmin/lemonfate-metapi-src/docker/docker-compose.lemonfate.yml docker-compose.yml
sudo docker compose pull
sudo docker compose up -d
for i in $(seq 1 30); do
  curl -fsS http://127.0.0.1:4000/healthz && break
  sleep 2
done
```

确认以下结果：

```bash
curl -fsS http://127.0.0.1:4000/ | grep -o '<title>[^<]*</title>'
cat /metapi/runtime/current/lemonfate-brand.json   # 应为 brand-v1.4.1-r1
ls -lt /metapi/runtime/releases /metapi/runtime/release-backups | head
```

`/healthz`、首页标题、登录页、Logo、favicon、About 和更新中心只读卡全部通过后，
使用管理员令牌请求 `GET /api/update-center/status`，确认诊断接口返回
`latestRelease` 来自 `Lemonfate-Team/metapi`（当前无 Release 时应为 `null`），并且
更新中心写接口仍返回 `409 BRAND_BUILD_READ_ONLY`。不要把管理员令牌写入命令历史、
日志或文档。

## 回滚

`brand-v1.4.1-r1` 升级了 Node.js 26 LTS 并新增 `0034..0038` 数据库迁移。从 `brand-v1.4.1-r1`
回滚到 `brand-v1.4.0-r5` 时，必须停止容器并完整恢复切换前备份的 `data`、`runtime` 与
Compose 文件：

```bash
cd /metapi
sudo docker compose stop
sudo rm -rf /metapi/data /metapi/runtime
sudo tar -xzf /home/vpsadmin/lemonfate-141-backup/data-pre-141.tar.gz -C /metapi
sudo tar -xzf /home/vpsadmin/lemonfate-141-backup/runtime-pre-141.tar.gz -C /metapi
sudo cp /metapi/docker-compose.yml.brand-v1.4.1-r1.bak /metapi/docker-compose.yml
sudo docker compose up -d
```

自 r2 起，同版本品牌升级会自动保留旧 release 备份，目录位于
`/metapi/runtime/release-backups/`。由于 r5 新增了 `0033_fingerprint_protocol_strategy`
数据库迁移，从 r5 回滚到 r4 或更早版本时，必须先恢复迁移前快照
`/home/vpsadmin/lemonfate-r5-backup/hub-final-pre-r5.db`（清除 `-wal`/`-shm` 并恢复文件属主），
再恢复目标 runtime release 与 Compose 镜像：

```bash
cd /metapi
sudo docker compose stop
sudo rm -f data/hub.db-wal data/hub.db-shm
sudo cp /home/vpsadmin/lemonfate-r5-backup/hub-final-pre-r5.db data/hub.db
sudo chown linuxuser:linuxuser data/hub.db
ls -lt runtime/release-backups
# 选择 1.4.0-brand-v1.4.0-r4-* 备份目录
sudo mv runtime/releases/1.4.0 "runtime/release-backups/1.4.0-brand-v1.4.0-r5-rollback-$(date -u +%Y%m%dT%H%M%SZ)"
sudo mv runtime/release-backups/1.4.0-brand-v1.4.0-r4-*/ runtime/releases/1.4.0
sudo rm -f runtime/current
sudo ln -s releases/1.4.0 runtime/current
sudo cp docker-compose.yml.brand-v1.4.0-r5.bak docker-compose.yml
sudo docker compose up -d
```

如果回滚目标（r1 或官方 v1.4.0）不支持 `0031` 数据库迁移，必须先恢复迁移前的
数据库快照，否则 runner 会拒绝启动。迁移前快照保存在
`/home/vpsadmin/lemonfate-r2-backup/hub-final-pre-r2.db`（在线备份，包含 0031 之前
的数据）：

```bash
cd /metapi
sudo docker compose stop
sudo rm -f data/hub.db-wal data/hub.db-shm
sudo cp /home/vpsadmin/lemonfate-r2-backup/hub-final-pre-r2.db data/hub.db
sudo chown linuxuser:linuxuser data/hub.db
# 之后再恢复目标 runtime release / Compose 镜像并启动
```

回滚到官方镜像时，恢复官方 Compose 和官方 runtime release 备份，并重建
`runtime/current` 指针：

```bash
cd /metapi
sudo mv runtime/releases/1.4.0 "runtime/release-backups/1.4.0-brand-rollback-$(date -u +%Y%m%dT%H%M%SZ)"
sudo mv runtime/official-1.4.0-release-backup runtime/releases/1.4.0
sudo rm -f runtime/current
sudo ln -s releases/1.4.0 runtime/current
sudo cp docker-compose.yml.brand-v1.4.0-r1.bak docker-compose.yml
sudo sed -i 's#^\(\s*image:\).*#\1 lemonfate-rollback:official-v1.4.0#' docker-compose.yml
sudo docker compose up -d
```

- 切换前冻结的官方镜像为 `lemonfate-rollback:official-v1.4.0`，digest 为
  `sha256:6d8d0aef14e5695180cf99cd3547c9046341aa7ee3e9a68df651d8a11011bbbc8`。
- `/metapi/runtime/official-1.4.0-release-backup` 是官方 runtime release 备份。
- 旧官方镜像和至少两个历史品牌镜像必须保留。Caddy、Cloudflare、域名与证书不需要修改；
  如资源仍是旧图，检查响应内容 hash、`Cache-Control`、ETag 与
  `cf-cache-status`，再做浏览器强制刷新。
