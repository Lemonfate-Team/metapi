# Lemonfate 品牌构建部署与回滚

本指南只适用于 Lemonfate 团队维护的 `brand-v1.4.0-r1`。上游业务代码固定于
Metapi v1.4.0，Docker 镜像固定为：

```text
maocat823/lemonfate-metapi:brand-v1.4.0-r1
```

不要在生产 Compose 中使用 `latest-brand`。该可变标签只用于查看最新品牌构建。

## 发布前检查

1. 在 GitHub Actions 运行 `Lemonfate Brand Build`，确认资源、类型检查、测试、
   Web/Server 构建、amd64 OCI 归档和容器 smoke test 全部通过。
2. 下载 `lemonfate-metapi-brand-<sha>-amd64` artifact 到本机。
3. 完成 1440px/375px、中英文、明暗主题、键盘焦点和更新中心只读行为验收。
4. 只有验收通过后才创建带注释 tag `brand-v1.4.0-r1`，由 tag 工作流推送
   `maocat823/lemonfate-metapi:brand-v1.4.0-r1` 与 `:latest-brand`。

## GitHub Actions Secret

在 `Lemonfate-Team/metapi` 仓库设置：

| Secret | 用途 |
| --- | --- |
| `DOCKERHUB_USERNAME` | `maocat823` |
| `DOCKERHUB_TOKEN` | 仅限 `maocat823/lemonfate-metapi` 读写的 Docker Hub PAT |

不要把 token 写入 README、Compose、workflow、镜像、日志或聊天记录。发布后立即撤销
已经泄露的旧 PAT。

## 生产蓝绿验证

生产目录保持 `/metapi`。仓库提供
`docker/docker-compose.lemonfate.yml` 作为生产模板，复制到 `/metapi/docker-compose.yml`
前先备份现有文件。验证前执行：

```bash
cd /metapi
cp docker-compose.yml docker-compose.yml.brand-v1.4.0-r1.bak
sudo docker inspect metapi-metapi-1 --format '{{.Image}}' | tee /tmp/metapi-official.digest
sudo sqlite3 /metapi/data/hub.db ".backup '/tmp/hub.brand-validation.db'"
mkdir -p /tmp/lemonfate-brand-validation/data /tmp/lemonfate-brand-validation/runtime
sudo cp /tmp/hub.brand-validation.db /tmp/lemonfate-brand-validation/data/hub.db
sudo chown -R 1000:1000 /tmp/lemonfate-brand-validation
```

将 OCI tar 传到 VPS 后先加载，再按下一节启动只监听本机的 4001：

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
    maocat823/lemonfate-metapi:brand-v1.4.0-r1 >/dev/null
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

确认 `/healthz`、首页标题、登录页、Logo、favicon、About 和更新中心只读卡全部通过。

## 回滚

健康检查、首页、登录页、Logo 或关键资源任一失败，立即恢复旧 Compose 和官方 digest：

```bash
cd /metapi
sudo cp docker-compose.yml.brand-v1.4.0-r1.bak docker-compose.yml
official="$(cat /tmp/metapi-official.digest)"
sudo docker image tag "${official}" lemonfate-rollback:official
sudo sed -i "s#maocat823/lemonfate-metapi:brand-v1.4.0-r1#lemonfate-rollback:official#" docker-compose.yml
sudo docker compose up -d
```

旧官方镜像和至少两个历史品牌镜像必须保留。Caddy、Cloudflare、域名与证书不需要修改；
如资源仍是旧图，检查响应内容 hash、`Cache-Control`、ETag 与
`cf-cache-status`，再做浏览器强制刷新。
