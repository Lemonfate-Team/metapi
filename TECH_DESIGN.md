# Metapi 定制中转站技术设计

## 1. 设计边界

- `src/shared/fingerprint.d.ts` 是前后端指纹契约的唯一来源。
- `src/server/routes/api/fingerprint.ts` 负责认证、Zod 校验、HTTP 状态和委托；配置合并、检测决策、持久化编排及调度策略属于 `src/server/services/fingerprint/`。
- Web 由 `src/web/pages/Fingerprint.tsx`、`src/web/pages/fingerprint/`、`src/web/api.ts` 和共享 i18n 组成；页面只编排界面，不复制服务端检测策略。
- 品牌值由中立模块的单一 `BrandConfig` 提供。

## 2. 设置契约与存储

全局设置以 `settings` 单键 `fingerprint_settings` 保存，字段为 `enabled`、`scheduleEnabled`、`cron`、`sampleCount`、`timeoutMs`、`confidenceThreshold`、`alertStreak`、`retentionDays` 和 `updatedAt`。首次读取时提供兼容默认值：3、120000、0.9、2、90；默认 Cron 沿用历史 `0 3 * * *`，但若没有旧启用计划则不启动自动巡检。启动/读取时将旧 `fingerprint_schedule` 迁移或适配到新规范记录，保留既有用户排期和时区语义。

`fingerprint_targets` 增加 `enabled`（默认 true）、`sample_count_override`、`timeout_ms_override`、`confidence_threshold_override`、`alert_streak_override` 和 `note`。覆盖列可空；API 的 `null` 明确清除覆盖。目标原有唯一约束及历史引用保持不变。

Drizzle schema、SQLite migration 与 checked-in schema artifacts 同步；MySQL/Postgres 引导和升级产物必须经 schema contract 生成。迁移仅增加字段和设置兼容，不重写历史结果。

## 3. 有效配置与执行

服务在每次运行前读取全局设置和目标，合并出 `FingerprintEffectiveSettings`，并返回每项值及来源（global/target）。目标禁用时拒绝手动和自动运行；目标未纳入巡检时仅跳过自动运行。全局关闭只阻止自动运行。管理员手动请求仍可运行启用目标。

有效设置包含样本数、单样本超时、置信度阈值和疑似轮数。API 使用 Zod 对整数范围、置信度区间及五段 Cron 进行校验；服务再次确保执行参数合法。采样和超时传入 `sample.ts`，阈值及连续轮数传入 `decision.ts` / 告警状态机。

`lmfpd-sdk` 0.4.0 的 `generateChallenges` 只接受 1–3 个 challenge，只有三份完整响应可计算校准置信度。因此有效样本数限制为 1–3；少于 3 份完整样本时置信度为 null，状态只能为部分/不确定/未确认等适当结果，不可按置信度阈值确认为匹配或触发置信度疑似告警。超时按单个样本请求应用。

## 4. 告警与参考库

连续疑似计数、阈值比较、恢复和抑制均由服务层状态机处理，并持久化现有兼容的 alert 字段。不得因新设置调用 `notifyMismatch()`、`sendNotification()` 或邮件/Webhook/站内通知渠道；既有历史告警枚举保持可读取。页面可提供告警状态与异常汇总。

参考库服务沿用 `reference.ts` 的缓存和 single-flight。刷新 endpoint 调用 SDK 的缓存刷新机制并返回真实加载状态；当 SDK 返回旧缓存并后台刷新时，响应需表达刷新已启动/旧版本仍可用，后续读取反映更新结果。刷新失败不清除有效旧缓存。

## 5. API

保留现有目标、运行、历史、选项、目录和 schedule API，并增加：

- `GET /api/fingerprint/settings`：全局设置、服务器时区及目录加载状态。
- `PUT /api/fingerprint/settings`：校验并保存全局设置，更新调度器。
- `POST /api/fingerprint/catalogue/refresh`：启动/执行目录刷新并回报可确认的状态。
- `GET /api/fingerprint/targets/:id/effective-settings`：返回合并值及来源。

目标创建与更新接受可选覆盖字段，`null` 清除覆盖。旧 schedule API 作为兼容适配器映射到新设置源，避免双写出不同配置。

## 6. Web 结构

指纹页面按总览、全局设置、目标列表和告警/结果区域组织。目标表单单独位于 fingerprint 域子目录，并复用共享表单、错误提示、MobileCard、ResponsiveFilterPanel、useIsMobile 和现有 token。表单提交后局部更新相关查询；失败时保留输入并显示服务端错误。覆盖项同时显示继承全局值和最终生效值。计划/配置复杂面板维持域内组件边界，避免在顶层页面继续堆叠状态和渲染。

## 7. 验证

覆盖设置默认值与旧 schedule 兼容、全局读写和非法范围/Cron、目标 CRUD/禁用/巡检排除/覆盖清除/继承、有效配置合并、SDK 样本限制、单样本超时、不完整样本决策、连续疑似与恢复/抑制、无通知副作用、参考库刷新成功/失败/缓存保留、迁移幂等及中英文和移动布局。检查路由/服务边界。完成后运行相关 Vitest、类型检查、构建和 `npm run repo:drift-check`。

## 8. 品牌兼容

BrandConfig 是名称、文案、颜色、链接、资源和构建信息的唯一来源，构建生成静态资源和 CSS token。品牌版更新中心写接口返回 `409 BRAND_BUILD_READ_ONLY`；`/healthz` 保持现有版本契约。
