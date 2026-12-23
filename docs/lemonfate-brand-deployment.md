# Lemonfate 品牌构建部署与回滚

本指南适用于 Lemonfate 团队维护的 `brand-v1.4.0-r2`。上游业务代码固定于
Metapi v1.4.0，Docker 镜像固定为：

```text
maocat823/lemonfate-metapi:brand-v1.4.0-r2
```

不要在生产 Compose 中使用 `latest-brand`。该可变标签只用于查看最新品牌构建。

## r2 变更

- 更新中心仍为只读：`PUT /api/update-center/config`、`POST /api/update-center/check`、
  `POST /api/update-center/deploy`、`POST /api/update-center/rollback` 均返回
  `409 BRAND_BUILD_READ_ONLY`。
- 更新检测源改为 `Lemonfate-Team/metapi` 的 GitHub Releases；`GET /api/update-center/status`
  不再读取 `cita-777/metapi`。当前仓库还没有 GitHub Release 时，该诊断接口返回
  `latestRelease: null` 属于预期。
- 容器入口 `docker-runner.mjs` 增加了同版本品牌构建刷新：当镜像内 bootstrap 的
  `lemonfate-brand.json` 与当前 runtime release 不同、且上游版本和通道相同时，
  启动过程会先把旧 release 移动到 `/metapi/runtime/release-backups/`，再从镜像内
  `/app/bootstrap` 重新引导。用户数据目录 `/metapi/data` 不受影响。
- r2 同时包含远端品牌分支的 Dubias 模型指纹验证功能及新增的 `0031` 数据库迁移。
  上线前必须重新做数据库一致性快照，并在 4001 验证容器里确认迁移与接口正常。
- 因此从 r1 升级到 r2 只需 `docker compose pull && docker compose up -d`，不再需要
  手工删除 `runtime/releases/1.4.0`。

## 发布前检查

1. 在 GitHub Actions 运行 `Lemonfate Brand Build`，确认资源、类型检查、测试、
   Web/Server 构建、amd64 OCI 归档和容器 smoke test 全部通过。
2. 下载 `lemonfate-metapi-brand-<sha>-amd64` artifact 到本机。
3. 完成 1440px/375px、中英文、明暗主题、键盘焦点和更新中心只读行为验收。
4. 只有验收通过后才创建带注释 tag `brand-v1.4.0-r2`，由 tag 工作流推送
   `maocat823/lemonfate-metapi:brand-v1.4.0-r2` 与 `:latest-brand`。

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
cp docker-compose.yml docker-compose.yml.brand-v1.4.0-r2.bak
sudo docker inspect metapi-metapi-1 --format '{{.Image}}' | tee /tmp/metapi-current.digest
sudo sqlite3 /metapi/data/hub.db ".backup '/tmp/hub.brand-validation.db'"
mkdir -p /tmp/lemonfate-brand-validation/data /tmp/lemonfate-brand-validation/runtime
sudo cp /tmp/hub.brand-validation.db /tmp/lemonfate-brand-validation/data/hub.db
sudo chown -R 1000:1000 /tmp/lemonfate-brand-validation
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
    maocat823/lemonfate-metapi:brand-v1.4.0-r2 >/dev/null
'
```

用 SSH 转发访问 `http://127.0.0.1:4001`，检查 `/healthz` 必须为 `version: "1.4.0"`。

## 生产切换

视觉和 HTTP 验收通过后，安装固定版本 Compose 模板并切换到品牌镜像：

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
cat /metapi/runtime/current/lemonfate-brand.json   # 应为 brand-v1.4.0-r2
ls -lt /metapi/runtime/release-backups | head      # r2 启动时自动创建的旧 release 备份
```

`/healthz`、首页标题、登录页、Logo、favicon、About 和更新中心只读卡全部通过后，
使用管理员令牌请求 `GET /api/update-center/status`，确认诊断接口仍可访问、更新中心
写接口仍返回 `409 BRAND_BUILD_READ_ONLY`。不要把管理员令牌写入命令历史、日志或文档。

## 回滚

自 r2 起，同版本品牌升级时会自动保留旧 release 备份，目录位于
`/metapi/runtime/release-backups/`。回滚到上一个品牌构建（例如 r2 → r1）时，
需要同时恢复旧镜像和旧 runtime release：

```bash
cd /metapi
sudo docker compose stop
ls -lt runtime/release-backups
# 选择 1.4.0-brand-v1.4.0-r1-* 备份目录
sudo mv runtime/releases/1.4.0 "runtime/release-backups/1.4.0-r2-rollback-$(date -u +%Y%m%dT%H%M%SZ)"
sudo mv runtime/release-backups/1.4.0-brand-v1.4.0-r1-*/ runtime/releases/1.4.0
sudo rm -f runtime/current
sudo ln -s releases/1.4.0 runtime/current
sudo sed -i 's#brand-v1.4.0-r2#brand-v1.4.0-r1#' docker-compose.yml
sudo docker compose up -d
```

回滚到官方镜像时，恢复切换前保存的官方 Compose 和官方 runtime release 备份，
并重建 `runtime/current` 指针：

```bash
cd /metapi
sudo docker compose stop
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
