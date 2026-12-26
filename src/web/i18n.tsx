import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { zhToEnSupplemental } from './i18n.supplement.js';
import { BRAND_CONFIG, brandText } from '../brand/config.js';
import { enumTranslationContexts, type EnumTranslationContext } from './domain/enumTranslations';

export type Language = 'zh' | 'en';

const LANGUAGE_STORAGE_KEY = 'app_language';

const zhToEn: Record<string, string> = {
  '设置已保存，部分运行应用失败；请重试应用或重启服务': 'Settings were saved, but some changes are pending. Retry applying them or restart the service.',
  '配置已导入，部分运行设置待生效；请重试应用或重启服务': 'Configuration was imported, but some settings are pending. Retry applying them or restart the service.',
  '通知测试：成功': 'Notification test: delivered',
  "状态暂时无法确认": "Status is temporarily unavailable",
  "读取仪表盘失败，请刷新后查看最新统计。": "Could not read the dashboard. Refresh to see the latest statistics.",
  "尚无统计快照": "No statistics snapshot yet",
  "正在等待仪表盘数据。": "Waiting for dashboard data.",
  "统计快照已过期": "Statistics snapshot has expired",
  "最近一分钟没有获得新快照，请刷新后查看。": "No fresh snapshot in the last minute. Refresh to see current statistics.",
  "尚无调用记录": "No request records yet",
  "过去 24 小时没有可用于判断的调用记录。": "No request records are available for the past 24 hours.",
  "近期有失败记录": "Recent failures recorded",
  "过去 24 小时出现过失败请求，可在使用日志中查看原因。": "Some requests failed in the past 24 hours. See usage logs for details.",
  "统计已更新": "Statistics updated",
  "过去 24 小时的调用记录未出现失败。": "No failures were recorded in the past 24 hours.",
  "更新状态未知": "Update status unknown",
  "暂时无法读取更新状态，请重新检查。": "Update status could not be read. Check again.",
  "正在读取更新状态": "Reading update status",
  "等待本地运行时返回状态。": "Waiting for the local runtime status.",
  "更新任务失败": "Update task failed",
  "请查看下方任务日志，确认失败原因。": "See the task logs below for the failure reason.",
  "已回滚版本": "Version rolled back",
  "请核对当前版本，并查看下方任务日志。": "Check the current version and task logs below.",
  "正在等待重启": "Waiting for restart",
  "更新中心正在等待运行时确认。": "The update center is waiting for runtime confirmation.",
  "正在检查更新": "Checking for updates",
  "正在读取可用版本信息。": "Reading available release information.",
  "正在下载更新": "Downloading update",
  "正在准备新版本": "Preparing new version",
  "正在切换版本": "Switching versions",
  "正在执行更新任务": "Running update task",
  "进度与具体步骤见下方任务日志。": "See the task logs below for progress and details.",
  "使用外部更新方式": "Use an external update method",
  "当前运行方式不支持应用内升级。": "This runtime does not support in-app updates.",
  "更新中心待命": "Update center ready",
  "当前没有执行中的更新任务。": "No update task is currently running.",
  "等待请求": "Ready for a request",
  "准备好，等你的下一次请求。": "Ready for your next request.",
  "正在处理请求": "Processing request",
  "当前请求仍在执行，请稍候。": "The current request is still running.",
  "本次请求已完成": "Request completed",
  "已收到本次请求的完成结果。": "The completion result for this request was received.",
  "已停止": "Stopped",
  "你已停止本次生成，可以修改内容后再试。": "You stopped this generation. Edit your input and try again.",
  "回复已结束，需留意": "Response ended without confirmation",
  "已收到内容，但未收到上游的完成信号。": "Content was received, but the upstream did not confirm completion.",
  "请求失败": "Request failed",
  "任务状态暂时未知": "Task status temporarily unknown",
  "暂时无法读取任务进度，正在重新连接。": "Task progress is unavailable. Reconnecting.",
  "快照时间": "Snapshot time",
  '管理员': 'Admin',
  '登录令牌无效': 'Invalid admin token',
  '当前 IP 不在管理白名单中': 'Current IP is not in admin allowlist',
  '当前识别到的管理端 IP（由服务端判定）：': 'Current recognized admin IP (server-side detected):',
  '无法连接到服务器': 'Unable to connect to server',
  '请输入管理员令牌后继续。': 'Enter admin token to continue.',
  '管理员令牌': 'Admin Token',
  '管理员入口': 'Admin Access',
  '部署文档': 'Deployment Docs',
  '管理员登录后继续。': 'Continue with admin sign-in.',
  '仅校验本地服务访问权限，不会把令牌发送到第三方。': 'Only checks local service access and never sends the token to a third party.',
  '验证中...': 'Verifying...',
  '登录': 'Sign In',
  '中转站的中转站': 'The Hub of Hubs',
  '把分散的 New API / One API / OneHub 等站点聚合成统一网关，自动发现模型、智能路由、成本更优。': 'Turn fragmented New API / One API / OneHub sites into one unified gateway with auto model discovery, smart routing, and better cost control.',
  '兼容 New API / One API / OneHub / DoneHub / Veloera / AnyRouter / Sub2API': 'Compatible with New API / One API / OneHub / DoneHub / Veloera / AnyRouter / Sub2API',
  '用户名不能为空': 'Username cannot be empty',
  '用户名最多 24 个字符': 'Username can be at most 24 characters',
  '个人信息': 'Profile',
  '右上角头像实时预览': 'Top-right avatar live preview',
  '用户名': 'Username',
  '例如：小王': 'e.g. Alex',
  '头像（Dicebear 随机） · 风格：': 'Avatar (Dicebear Random) · Style:',
  '换一个随机头像': 'Randomize Avatar',
  '取消': 'Cancel',
  '保存': 'Save',
  '关闭': 'Close',
  '打开': 'Open',
  '导航': 'Navigate',
  '重置': 'Reset',
  '全部': 'All',
  '清空': 'Clear',
  '全部已读': 'Mark All Read',
  '控制台': 'Console',
  '仪表盘': 'Dashboard',
  '站点': 'Sites',
  '账号': 'Accounts',
  '未关联站点': 'Unlinked Site',
  '余额': 'Balance',
  '令牌管理': 'Account Tokens',
  '签到记录': 'Check-in Logs',
  '全部签到': 'Check In All',
  '签到中...': 'Checking In...',
  '刷新状态中...': 'Refreshing...',
  '刷新账户状态': 'Refresh Account Status',
  '+ 添加账号': '+ Add Account',
  '路由': 'Routes',
  '模型路由': 'Model Routes',
  '使用日志': 'Usage Logs',
  '暂无使用日志': 'No Usage Logs',
  '可用性监控': 'Availability Monitor',
  '模型指纹': 'Model Fingerprints',
  '系统': 'System',
  '设置': 'Settings',
  '程序日志': 'System Logs',
  '导入/导出': 'Import/Export',
  '通知设置': 'Notification Settings',
  '暂无通知': 'No Notifications',
  '模型广场': 'Model Marketplace',
  '模型广场刷新进行中': 'Marketplace refresh in progress',
  '已开始刷新模型广场': 'Started refreshing marketplace',
  '没有找到匹配结果': 'No matching results',
  '搜索站点、账号、模型、日志...': 'Search sites, accounts, models, logs...',
  '模型操练场': 'Model Playground',
  '模型测试': 'Model Testing',
  '关于': 'About',
  '关于 Metapi': 'About Metapi',
  '站点文档': 'Site Docs',
  '任务状态已更新': 'Task status updated',
  '会话已过期，请重新登录': 'Session expired, please sign in again',
  '首次使用建议先阅读站点文档：': 'For first-time setup, read site docs: ',
  '首次使用建议先阅读快速上手：': 'For first-time setup, start with Quick Start: ',
  '首次使用建议先阅读快速开始：': 'For first-time setup, start with Quick Start: ',
  '个人信息已保存': 'Profile saved',
  '搜索': 'Search',
  '搜索 (Ctrl+K)': 'Search (Ctrl+K)',
  '通知': 'Notifications',
  '浅色': 'Light',
  '深色': 'Dark',
  '跟随系统': 'Follow System',
  '浅色模式': 'Light Mode',
  '深色模式': 'Dark Mode',
  '退出登录': 'Sign Out',
  '收起侧边栏': 'Collapse Sidebar',
  '系统设置': 'System Settings',
  '站点管理': 'Site Management',
  '账号管理': 'Connection Management',
  '导入 / 导出': 'Import / Export',
  '监控内嵌': 'Embedded Monitor',
  '品牌': 'Brands',
  '全部品牌': 'All Brands',
  '其他': 'Other',
  '供应商': 'Providers',
  '排序方式': 'Sort By',
  '使用次数': 'Request Count',
  '隐藏已禁用': 'Hide Disabled',
  '暂无启用的站点': 'No Enabled Sites',
  '暂无启用的连接': 'No Enabled Connections',
  '关闭“隐藏已禁用”可查看已禁用项。': 'Turn off "Hide Disabled" to view disabled items.',
  '连接代理（可选）': 'Connection Proxy (Optional)',
  '留空时使用站点或系统代理；填写后用于此连接的验证和后续请求。': 'Leave blank to use the site or system proxy. A custom proxy applies to verification and subsequent requests for this connection.',
  '统计范围': 'Reporting Period',
  '全部模型按调用次数排序，每页 10 项': 'All Models by Request Count, 10 per Page',
  '模型用量分页': 'Model Usage Pagination',
  '上一页': 'Previous Page',
  '下一页': 'Next Page',
  '账号数': 'Accounts',
  '令牌数': 'Tokens',
  '延迟': 'Latency',
  '成功率': 'Success Rate',
  '名称': 'Name',
  '收起': 'Collapse',
  '筛选': 'Filter',
  '加载元数据中...': 'Loading metadata...',
  '卡片视图': 'Card View',
  '表格视图': 'Table View',
  '模糊搜索模型名称': 'Fuzzy Search Model Name',
  '覆盖槽位': 'Coverage Slots',
  '去重账号': 'Unique Accounts',
  '平均延迟': 'Avg Latency',
  '共': 'Total',
  '个模型': 'models',
  '个账号': 'accounts',
  '个令牌': 'tokens',
  '个站点': 'sites',
  '令牌': 'Token',
  '复制': 'Copy',
  '复制模型名': 'Copy Model Name',
  '展开': 'Expand',
  '健康': 'Healthy',
  '风险': 'Risk',
  '低延迟': 'Low Latency',
  '基础信息': 'Basic Info',
  '接口能力': 'Endpoint Capabilities',
  '分组计费': 'Group Pricing',
  '暂无标签': 'No Tags',
  '未提供': 'Not Provided',
  '暂无价格元数据': 'No Pricing Metadata',
  '正在加载价格元数据...': 'Loading pricing metadata...',
  '正在加载模型元数据...': 'Loading model metadata...',
  '上游未提供模型说明。': 'Upstream did not provide a model description.',
  '上游未提供文字说明，但已同步标签、能力或价格信息。': 'Upstream did not provide a text description, but tags, capabilities, or pricing data were synchronized.',
  '当前上游仅返回模型 ID，未返回说明字段（常见于很多站点）。': 'The upstream returned only model IDs and no description field (common on many sites).',
  '暂无模型数据': 'No Model Data',
  '请先检查站点与账号状态，然后点击刷新。': 'Check site and account status first, then refresh.',
  '模型名称': 'Model Name',
  '操作': 'Actions',
  '每页条数': 'Rows Per Page',
  '查看': 'Viewing',
  '来自供应商': 'From Provider',
  '品牌的所有模型': 'Brand Models',
  '的模型': 'models',
  '其他未归类的模型': 'Other uncategorized models',
  '所有模型 accountCount 累计值，同一账号在多个模型中会重复计数': 'Cumulative accountCount across all models; same account may be counted repeatedly.',
  '当前筛选范围内去重后的唯一账号数': 'Unique deduplicated accounts in current filters.',
  '刷新选中概率': 'Refresh Selection Probability',
  '自动重建': 'Auto Rebuild',
  '手动增改路由': 'Manual Route Edit',
  '隐藏手动模式': 'Hide Manual Mode',
  '新建群组': 'Create Group',
  '收起群组创建': 'Hide Group Creator',
  '用于创建群组路由（聚合多个上游模型为一个下游模型名，即模型重定向）；自动路由仍会保持开启。': 'Use this to create a group route (aggregate multiple upstream models as one downstream model name); auto-routing remains enabled.',
  '群组显示名（可选，例如 claude-opus-4-6）': 'Group display name (optional, e.g. claude-opus-4-6)',
  '创建群组': 'Create Group',
  '群组已创建': 'Group created',
  '创建群组失败': 'Failed to create group',
  '搜索模型路由...': 'Search model routes...',
  '通道数量': 'Channel Count',
  '排序字段': 'Sort Field',
  '切换排序方向': 'Toggle Sort Direction',
  '升序 ↑': 'Ascending ↑',
  '降序 ↓': 'Descending ↓',
  '手动模式适合高级场景；自动路由仍会保持开启。': 'Manual mode fits advanced scenarios; auto-routing stays enabled.',
  '路由名称（可选，例如 claude 系列）': 'Route name (optional, e.g. Claude Series)',
  '图标（可选，支持 emoji）': 'Icon (optional, supports emoji)',
  '模型匹配（如 gpt-4o、claude-*、re:^claude-.*$）': 'Model pattern (e.g. gpt-4o, claude-*, re:^claude-.*$)',
  '正则请使用 re: 前缀；例如 re:^claude-(opus|sonnet)-4-6$': 'Use re: prefix for regex, e.g. re:^claude-(opus|sonnet)-4-6$',
  '模型映射 key 支持精确匹配、通配符和 re: 正则；按顺序匹配，精确优先。': 'Model mapping keys support exact, glob and re: regex; evaluated in order with exact priority.',
  '规则预览：命中样本': 'Rule preview: matched samples',
  '当前暂无可预览模型，请先同步模型。': 'No preview models yet. Sync models first.',
  '当前规则未命中任何样本模型。': 'Current rule does not match any sample models.',
  '仅展示前 12 个命中样本。': 'Showing only the first 12 matched samples.',
  '映射预览': 'Mapping preview',
  '启用': 'Enabled',
  '禁用': 'Disabled',
  '通道': 'channels',
  '按模型过滤': 'Filter by model',
  '排序保存中': 'Saving order',
  '删除路由': 'Delete Route',
  '选择账号': 'Select Account',
  '条路由': 'routes',
  '品牌路由': 'Brand Routes',
  '群组': 'Groups',
  '全部群组': 'All Groups',
  '群组路由': 'Group Routes',
  '查看群组路由': 'Viewing group routes',
  '查看未归类品牌路由': 'Viewing uncategorized brand routes',
  '当前精确路由': 'Current exact routes',
  '条，为避免首屏卡顿，默认不自动计算概率，点击“加载选择解释”后按需获取。': 'routes. To avoid first-screen lag, probabilities are not auto-calculated by default. Click "Load Selection Explanation" to fetch when needed.',
  '通配符路由按请求实时决策；概率解释仅在精确模型路由中展示。': 'Wildcard routes are decided in real time; probability explanation is shown only for exact model routes.',
  '通配符路由按请求实时决策；概率解释在当前路由内统一估算。': 'Wildcard routes are decided in real time; probability explanation is estimated uniformly within the current route.',
  '系统会根据模型可用性自动生成路由。优先级按 P0/P1 等桶管理，同一桶内可有多个通道；拖动通道或灰色分隔线即可调整。精确模型路由会自动过滤只支持该模型的账号和令牌。群组路由中的优先级调整会直接回写来源通道。选中概率表示请求到达时该通道被选中的概率。成本来源优先级为：实测成本 → 账号配置成本 → 目录参考价 → 默认回退单价。': 'Routes are auto-generated by model availability. Priorities are managed as P0/P1 buckets, and multiple channels can share the same bucket; drag channels or the gray separators to adjust them. Exact model routes auto-filter accounts and tokens that support that model. Priority edits inside group routes write back to the source channels directly. Selection probability is the chance a channel is chosen. Cost priority: measured cost -> account configured cost -> catalog reference price -> default fallback unit price.',
  '该群组会将多个来源模型聚合为一个对外模型名；这里调整优先级桶时会直接回写来源通道。若某个来源模型被其他群组复用，保存前会提示影响范围。': 'This group aggregates multiple source models into one public model name. Priority bucket edits here write back to the source channels directly. If a source model is reused by other groups, you will be warned about the impact before saving.',
  '通配符路由按请求实时决策；下方优先级桶在整条路由内全局生效，来源模型只作为通道标签展示。': 'Wildcard routes decide per request. The priority buckets below apply globally across the whole route, while source models are shown only as channel labels.',
  '系统会根据模型可用性自动生成路由；精确模型路由会自动过滤只支持该模型的账号和令牌。': 'Routes are auto-generated by model availability; exact model routes auto-filter accounts and tokens that support that model.',
  'P 值是硬优先级，只会在当前最高可用优先级内结合权重、成本和健康度随机选择': 'P value is a hard priority. Selection stays within the highest available priority tier, then chooses randomly using weight, cost, and health signals.',
  '忽略 P 值，按全局顺序依次调用；连续失败 3 次后进入分级冷却': 'Ignore P value and call in global order; after 3 consecutive failures the channel enters staged cooldown.',
  '先避开最近失败或不健康站点，再在稳定池里按顺序轮询；P 值表示轮询顺位': 'Avoid recently failed or unhealthy sites first, then rotate through the stable pool in order; P value means rotation order.',
  '当前策略不看 P 值；如果之后切回其他策略，拖拽保存的顺序仍会保留。': 'This strategy does not use P value; if you switch back to other strategies later, the saved drag order is still kept.',
  '当前策略下，稳定站点会按 P 顺序轮换；不稳定站点会被自动降权或临时避让。': 'Under this strategy, stable sites rotate by P order; unstable sites are automatically downweighted or temporarily avoided.',
  '只要更高优先级还有可用通道，后面的通道本次就不会参与选择。': 'As long as a higher-priority tier still has available channels, later channels will not participate in this selection.',
  '选中概率用于解释当前策略下这一次请求更可能落到哪里；轮询和稳定优先更适合把它当作顺序参考。': 'Selection probability explains where this request is more likely to land under the current strategy; for round robin and stable first it is better treated as an order hint.',
  '代理端点': 'Proxy Endpoints',
  '路由行为': 'Routing Behavior',
  '指标口径': 'Metric Notes',
  'metapi 将多个上游兼容供应商聚合为统一的 OpenAI / Claude 下游兼容入口。': 'Metapi aggregates multiple upstream compatible providers into a unified OpenAI / Claude compatible downstream endpoint.',
  '核心目标：自动签到、自动模型发现、自动路由重建、统一代理可观测性。': 'Core goals: auto check-in, auto model discovery, auto route rebuild, and unified proxy observability.',
  '1. 路由根据模型可用性自动生成。': '1. Routes are auto-generated based on model availability.',
  '2. 当模型或账号发生变更时，路由通道会自动重建。': '2. Route channels are auto-rebuilt when models or accounts change.',
  '3. 手动覆盖配置为可选项，且会尽可能保留。': '3. Manual overrides are optional and kept whenever possible.',
  '4. 成本来源优先级：实测成本 → 账号配置成本 → 目录参考价 → 默认回退单价。': '4. Cost source priority: measured cost -> account configured cost -> catalog reference price -> default fallback unit price.',
  '5. 同站点多通道会进行概率分摊，避免仅因通道数量导致过度偏置。': '5. Multi-channel routes from the same site share probability to avoid bias from channel count alone.',
  '1. 模型广场价格来自上游目录数据，用于展示参考。': '1. Marketplace prices come from upstream catalog data for reference.',
  '2. 路由实测成本来自代理真实请求统计，两者不是同一数据源。': '2. Route measured cost comes from real proxy requests; it is not the same data source.',
  '3. 覆盖槽位是模型维度累计值；去重账号是唯一账号数。': '3. Coverage slots are model-level cumulative counts; unique accounts are deduplicated account counts.',
  '请求超时（': 'Request timed out (',
  '未知账号': 'Unknown Account',
  '未知站点': 'Unknown Site',
  '未知': 'Unknown',
  '未设置': 'Not Set',
  '成功': 'Success',
  '失败': 'Failed',
  '警告': 'Warning',
  '信息': 'Info',
  '异常': 'Error',
  '加载中...': 'Loading...',
  '刷新': 'Refresh',
  '保存中...': 'Saving...',
  '保存失败': 'Save failed',
  '同步中...': 'Syncing...',
  '同步': 'Sync',
  '添加': 'Add',
  '编辑': 'Edit',
  '删除': 'Delete',
  '选择站点': 'Select Site',
  '选择令牌（可选）': 'Select Token (optional)',
  '选择账号后同步站点令牌': 'Select an account to sync site tokens',
  '站点名称': 'Site Name',
  '站点 URL (例如 https://api.example.com)': 'Site URL (e.g. https://api.example.com)',
  '自动检测': 'Auto Detect',
  '检测中': 'Detecting',
  '保存站点': 'Save Site',
  '保存修改': 'Save Changes',
  '编辑站点': 'Edit Site',
  '添加站点': 'Add Site',
  '暂无站点': 'No Sites',
  '点击“+ 添加站点”开始使用。': 'Click "+ Add Site" to start.',
  '重建中...': 'Rebuilding...',
  '发送中...': 'Sending...',
  '导入中...': 'Importing...',
  '创建中...': 'Creating...',
  '更新中...': 'Updating...',
  '登录并添加...': 'Logging in and adding...',
  '添加中...': 'Adding...',
  '同步站点令牌': 'Sync Site Tokens',
  '同步全部账号': 'Sync All Accounts',
  '+ 新增令牌': '+ New Token',
  '保存通知设置': 'Save Notification Settings',
  '发送测试通知': 'Send Test Notification',
  '通知设置已保存': 'Notification settings saved',
  '测试通知已发送': 'Test notification sent',
  '操作失败': 'Operation failed',
  '操作已中止': 'Operation aborted',
  '清空日志': 'Clear Logs',
  '加载更多': 'Load More',
  '全部类型': 'All Types',
  '仅看未读': 'Unread Only',
  '时间': 'Time',
  '类型': 'Type',
  '级别': 'Level',
  '标题': 'Title',
  '内容': 'Content',
  '状态': 'Status',
  '已读': 'Read',
  '未读': 'Unread',
  '标记已读': 'Mark Read',
  '标记中...': 'Marking...',
  '清空中...': 'Clearing...',

  // About page
  '中转站的中转站 — 将你在各处注册的 New API / One API / OneHub 等 AI 中转站聚合为一个统一网关。一个 API Key、一个入口，自动发现模型、智能路由、成本最优。': 'The hub of hubs — aggregate all your New API / One API / OneHub relay sites into one unified gateway. One API Key, one endpoint, with auto model discovery, smart routing, and cost optimization.',
  '核心特色': 'Key Features',
  '统一代理网关': 'Unified Proxy Gateway',
  '一个 Key、一个入口，兼容 OpenAI / Claude 下游格式': 'One Key, one endpoint, compatible with OpenAI / Claude downstream formats',
  '智能路由引擎': 'Smart Routing Engine',
  '按成本、延迟、成功率自动选择最优通道，故障自动转移': 'Auto-selects the optimal channel by cost, latency, and success rate with automatic failover',
  '多站点聚合': 'Multi-Site Aggregation',
  '集中管理 New API / One API / OneHub / DoneHub / Veloera 等': 'Centrally manage New API / One API / OneHub / DoneHub / Veloera and more',
  '自动模型发现': 'Auto Model Discovery',
  '上游新增模型自动出现在模型列表，零配置路由生成': 'New upstream models appear automatically, with zero-config route generation',
  '跨站模型覆盖、定价对比、延迟与成功率实测数据': 'Cross-site model coverage, pricing comparison, latency and success rate metrics',
  '自动签到': 'Auto Check-in',
  '定时签到 + 余额刷新，不再手动操心': 'Scheduled check-in and balance refresh, never miss one again',
  '多渠道告警': 'Multi-Channel Alerts',
  'Webhook / Bark / Server酱 / 邮件，余额不足及时提醒': 'Webhook / Bark / ServerChan / Email — get notified when balance is low',
  '轻量部署': 'Lightweight Deployment',
  '单 Docker 容器，内置 SQLite，无外部依赖': 'Single Docker container with built-in SQLite, no external dependencies',
  '技术栈': 'Tech Stack',
  '高性能 Node.js 后端框架': 'High-performance Node.js backend framework',
  '用户界面库': 'User interface library',
  '端到端类型安全': 'End-to-end type safety',
  '原子化样式框架': 'Utility-first CSS framework',
  '轻量 TypeScript ORM': 'Lightweight TypeScript ORM',
  '零配置嵌入式数据库': 'Zero-config embedded database',
  '项目链接': 'Project Links',
  '数据与隐私': 'Data & Privacy',
  'Metapi 完全自托管，所有数据（账号、令牌、路由、日志）均存储在本地 SQLite 数据库中，不会向任何第三方发送数据。代理请求仅在你的服务器与上游站点之间直连传输。': 'Metapi is fully self-hosted. All data (accounts, tokens, routes, logs) is stored in a local SQLite database and never sent to any third party. Proxy requests travel directly between your server and upstream sites.',
  // Model fingerprint settings center
  '管理 Dubias 模型指纹全局策略、目标覆盖与站内告警状态。置信度仅反映库内匹配程度，不能证明模型身份。': 'Manage global Dubias model fingerprint policies, target overrides, and in-page alert states. Confidence only reflects closed-set similarity within the reference bank and cannot prove model identity.',
  '指纹检测总览': 'Fingerprint overview',
  '全局检测': 'Global detection',
  '已启用': 'Enabled',
  '已关闭': 'Disabled',
  '默认策略': 'Default policy',
  '样本': 'samples',
  '自动巡检已停止，启用目标仍可手动运行': 'Scheduled sweeps are stopped; enabled targets can still run manually',
  '正在加载全局策略...': 'Loading global policy...',
  '定时巡检': 'Scheduled sweep',
  '巡检运行中': 'Sweep active',
  '巡检已关闭': 'Sweep disabled',
  '巡检目标': 'Scheduled targets',
  '告警与异常（仅站内记录）': 'Alerts & failures (in-page only)',
  '启用目标': 'Enable target',
  '不发送邮件或 Webhook': 'No email or webhook sent',
  'Dubias 参考库': 'Dubias reference bank',
  '已就绪': 'Ready',
  '刷新中': 'Refreshing',
  '未加载': 'Unloaded',
  '加载中': 'Loading',
  '本地缓存可用': 'Local cache available',
  '尚无版本信息': 'No version info yet',
  '全局检测策略': 'Global detection policy',
  '作为所有未覆盖目标的默认值。仅保存页面状态，不发送外部通知。': 'Used as defaults for targets without overrides. Alert states are stored on this page only with no external notifications.',
  '最近保存': 'Last saved',
  '全局指纹设置已保存': 'Global fingerprint settings saved',
  '保存全局设置失败': 'Failed to save global settings',
  '启用全局指纹检测': 'Enable global fingerprint detection',
  '启用定时巡检': 'Enable scheduled sweep',
  '关闭全局检测后会停止自动巡检；管理员仍可手动运行已启用的检测目标。': 'Disabling global detection stops scheduled sweeps; administrators can still run enabled targets manually.',
  '定时巡检 Cron': 'Scheduled sweep Cron',
  '五段 Cron（分 时 日 月 周）': '5-field Cron (min hour day month weekday)',
  '每目标每轮样本数': 'Samples per target per round',
  'Dubias SDK 仅支持 1–3 个样本': 'Dubias SDK supports 1–3 samples only',
  '单样本超时（秒）': 'Per-sample timeout (seconds)',
  '范围 5–600 秒，按单个样本请求独立计时': 'Range 5–600 seconds, applied independently per sample request',
  '置信度阈值（%）': 'Confidence threshold (%)',
  '范围 50%–100%，仅 3 份完整样本参与校准判定': 'Range 50%–100%; calibrated scoring requires 3 complete samples',
  '连续疑似告警轮数': 'Consecutive suspected rounds',
  '范围 1–10 轮，达标后持久化告警状态': 'Range 1–10 rounds; alert state is persisted once reached',
  '历史保留天数': 'History retention days',
  '范围 1–365 天，不影响正在运行的记录': 'Range 1–365 days; running records are preserved',
  '少于 3 个样本时 Dubias 不会计算校准置信度，状态仅返回 partial/inconclusive，不会触发置信度疑似告警。': 'With fewer than 3 samples, Dubias does not compute calibrated confidence; rounds only return partial/inconclusive and cannot trigger confidence alerts.',
  '保存全局设置': 'Save global settings',
  '撤销修改': 'Revert changes',
  'Dubias 参考库状态': 'Dubias reference bank status',
  '刷新可能先返回现有本地缓存并在后台检查更新；不会在失败时清除有效旧缓存。': 'Refresh may return the existing local cache while checking updates in the background; valid cache is preserved on failure.',
  '当前版本': 'Current version',
  '模型数量': 'Model count',
  '本地缓存': 'Local cache',
  '可用': 'Available',
  '暂无缓存': 'No cache',
  '最近加载时间': 'Last loaded',
  '最近刷新请求': 'Last refresh requested',
  '正在请求刷新...': 'Requesting refresh...',
  '刷新参考库': 'Refresh reference bank',
  '刷新 Dubias 参考库失败': 'Failed to refresh Dubias reference bank',
  '告警与异常结果': 'Alerts & failures',
  '告警状态仅持久化并展示在此页面，不调用邮件、Webhook 或其他通知渠道；历史记录保持可读。': 'Alert states are persisted and displayed on this page only without email, webhook, or other external notifications; legacy history remains readable.',
  '告警筛选': 'Alert filter',
  '全部状态': 'All states',
  '疑似/抑制': 'Suspected/Suppressed',
  '已恢复': 'Recovered',
  '历史告警': 'Legacy alerts',
  '当前筛选下没有告警或异常记录': 'No alert or failure records match this filter',
  '查看历史': 'View history',
  '首选候选': 'Top candidate',
  '连续轮次': 'Streak',
  '检测目标': 'Detection targets',
  '筛选检测目标': 'Filter targets',
  '搜索站点、模型、备注或通道编号': 'Search site, model, note, or channel ID',
  '搜索检测目标': 'Search detection targets',
  '筛选目标状态': 'Filter target status',
  '全部目标': 'All targets',
  '已禁用': 'Disabled',
  '含参数覆盖': 'Overridden',
  '存在告警/失败': 'Alerted / Failed',
  '有效配置': 'Effective settings',
  '有效配置（来源）': 'Effective settings (source)',
  '开关状态': 'Toggles',
  '超时': 'Timeout',
  '阈值': 'Threshold',
  '轮数': 'Streak',
  '覆盖': 'Target',
  '全局': 'Global',
  '巡检': 'Schedule',
  '通道与模型': 'Channel & model',
  '预期模型': 'Expected model',
  '最近检测': 'Latest run',
  '立即检测': 'Run now',
  '目标已禁用，启用后可运行': 'Target is disabled; enable it to run',
  '历史': 'History',
  '移除': 'Remove',
  '手动指定': 'Manual override',
  '自动匹配': 'Auto match',
  '待确认预期': 'Expected model unconfirmed',
  '预期已变更，请重新检测': 'Expected model changed; re-run check',
  '上游模型': 'Upstream model',
  '备注': 'Note',
  '没有匹配的检测目标': 'No matching detection targets',
  '请调整搜索词或筛选条件后重试。': 'Adjust search or filter criteria and try again.',
  '还没有检测目标': 'No detection targets yet',
  '添加通道与模型后，可手动检测或勾选定时巡检。': 'Add a channel and model to run checks manually or opt in to scheduled sweeps.',
  '暂无可选通道，前往路由检查模型和通道状态': 'No eligible channels yet. Check model and channel status in Routes.',
  '添加检测目标': 'Add detection target',
  '编辑检测目标': 'Edit detection target',
  '选择通道与模型': 'Select channel & model',
  '搜索站点、模型或通道编号': 'Search site, model, or channel ID',
  '没有可添加的通道与模型': 'No channels or models available to add',
  '实际上游模型（只读）': 'Actual upstream model (read-only)',
  '搜索 Dubias 参考库': 'Search Dubias reference bank',
  '参考库中未找到': 'Not found in reference bank',
  '未确认预期模型时只显示候选排名，不触发不符告警。': 'When expected model is unconfirmed, only candidate rankings are shown and no mismatch alert is recorded.',
  '启用此检测目标': 'Enable this detection target',
  '纳入定时巡检': 'Include in scheduled sweep',
  '禁用目标后将同时阻止手动运行和自动巡检。': 'Disabling a target blocks both manual runs and scheduled sweeps.',
  '可选备注，例如线路用途或观察说明': 'Optional note, e.g. route purpose or observation notes',
  '参数覆盖（留空即继承全局默认值）': 'Parameter overrides (leave blank to inherit global defaults)',
  '样本数覆盖': 'Sample count override',
  '单样本超时覆盖（秒）': 'Per-sample timeout override (seconds)',
  '置信度阈值覆盖（%）': 'Confidence threshold override (%)',
  '连续疑似轮数覆盖': 'Alert streak override',
  '目标覆盖': 'Target override',
  '继承全局': 'Inherited',
  '恢复继承': 'Reset to global',
  '全局默认': 'Global default',
  '当前生效': 'Effective',
  '预计每轮最多发送': 'Estimated max requests per round:',
  '次上游请求，会消耗上游 token。保存目标不会立即检测。': 'upstream requests, consuming upstream tokens. Saving does not trigger a run.',
  '少于 3 个样本无法计算校准置信度，仅提供参考排名。': 'Fewer than 3 samples cannot compute calibrated confidence; only reference ranking is provided.',
  '保存检测目标失败': 'Failed to save detection target',
  '检测目标已保存': 'Detection target saved',
  '检测目标已启用': 'Detection target enabled',
  '检测目标已禁用': 'Detection target disabled',
  '已纳入巡检': 'Added to schedule',
  '已取消巡检': 'Removed from schedule',
  '已开始检测': 'Check started',
  '检测目标已移除': 'Detection target removed',
  '移除检测目标': 'Remove detection target',
  '只移除检测目标，保留通道和已有检测历史。': 'Only removes the detection target; keeps the channel and existing history.',
  '检测历史': 'Check history',
  '查看最新': 'Latest',
  '更早记录': 'Older',
  '记录保留': 'History retained for',
  '天。置信度只表示 Dubias 参考库内的相对匹配程度，不会发送外部通知。': 'days. Confidence only reflects relative similarity inside the Dubias reference bank and sends no external notifications.',
  '暂无检测记录': 'No check records yet',
  '手动检测': 'Manual run',
  '与预期一致': 'Matches expected',
  '疑似不符': 'Suspected mismatch',
  '样本不完整': 'Partial samples',
  '检测失败': 'Failed',
  '检测中断': 'Interrupted',
  '无法判定': 'Inconclusive',
  '未检测': 'Not checked',
  '疑似告警': 'Suspected alert',
  '持续异常，已抑制': 'Suppressed (ongoing)',
  '已恢复一致': 'Recovered',
  '历史告警失败': 'Legacy alert failed',
  '历史已发送': 'Legacy alert sent',
  '历史未配置渠道': 'Legacy channel unconfigured',
  '历史通知冷却中': 'Legacy alert throttled',
  '完整': 'Complete',
  '回答截断': 'Truncated',
  '有效数字不足': 'Insufficient valid numbers',
  '实际账号': 'Actual account',
  '连续达到告警条件的轮次': 'Consecutive qualifying rounds',
  '候选模型与库内置信度': 'Candidate models and closed-set confidence',
  '样本详情': 'Sample details',
  '参考库版本': 'Reference bank version',
  '每轮最多发送': 'Max requests per round:',
  '次请求（单目标可覆盖），会消耗上游 token。检测历史保留': 'requests (overridable per target), consuming upstream tokens. History retained for',
  '天。': 'days.',
  '每天': 'Daily',
  '重试': 'Retry',
  // Server-side fingerprint messages
  'Dubias 参考库已更新到新版本': 'Dubias reference bank updated to a new version',
  'Dubias 参考库已加载最新数据': 'Dubias reference bank loaded latest data',
  '已请求刷新 Dubias 参考库；SDK 已先返回现有缓存并在后台检查更新，请稍后重新查看版本状态': 'Refresh requested for Dubias reference bank; SDK returned existing cache and is checking updates in the background. Check version status again shortly.',
  '刷新 Dubias 参考库失败，请检查网络或本地缓存': 'Failed to refresh Dubias reference bank; check network or local cache',
  '刷新 Dubias 参考库失败，请检查网络或本地缓存；当前仍可继续使用已有本地缓存': 'Failed to refresh Dubias reference bank; check network or local cache. Existing local cache remains available.',
  '暂时无法加载 Dubias 参考库，请检查网络或本地缓存': 'Unable to load Dubias reference bank; check network or local cache',
  '暂时无法加载 Dubias 参考库': 'Unable to load Dubias reference bank',
  '请输入有效的五段 Cron 表达式': 'Please enter a valid 5-field Cron expression',
  '样本数不足 3 个，仅提供参考排名，无法计算校准置信度': 'Fewer than 3 samples; only reference ranking is provided without calibrated confidence',
  '有效样本不足或回答被截断': 'Insufficient valid samples or truncated response',
  '请确认预期模型': 'Please confirm expected model',
  '无校准置信度': 'No calibrated confidence',
  '无法评分': 'Unable to score',
  '全局模型指纹检测已关闭': 'Global model fingerprint detection is disabled',
  '目标已取消巡检': 'Target is opted out of scheduled sweep',
  '已有指纹检测正在执行，请稍后再试': 'A fingerprint check is already running; try again later',
  '检测目标不存在': 'Detection target not found',
  '检测配置已变更': 'Detection configuration changed',
  '服务重启时检测未完成': 'Check did not complete before service restart',
  '预期模型不在参考库中': 'Expected model is not in the reference bank',
  '通道绑定已变化，请重新添加检测目标': 'Channel binding changed; re-add the detection target',
  '检测通道、账号或模型不可用': 'Channel, account, or model is unavailable',
  '请选择有效的通道与模型': 'Please select a valid channel and model',
  '该通道与模型已添加': 'This channel and model are already added',
  '检测目标已变化，请刷新': 'Detection target changed; please refresh',
  '缺少目标设置': 'Missing target settings',
  '指纹检测参数无效': 'Invalid fingerprint detection parameters',
  '请求格式无效': 'Invalid request format',
  '无法处理指纹检测请求': 'Unable to process fingerprint detection request',
  '编号无效': 'Invalid ID',
  '全局启用开关无效': 'Invalid global enabled flag',
  '定时巡检开关无效': 'Invalid scheduled sweep flag',
  '备注必须是文本': 'Note must be text',
  '备注最多 500 个字符': 'Note must be at most 500 characters',
  '每轮样本数必须是 1–3 的整数': 'Samples per round must be an integer from 1 to 3',
  '样本数覆盖必须是 1–3 的整数': 'Sample count override must be an integer from 1 to 3',
  '单样本超时必须是 5000–600000 毫秒的整数': 'Per-sample timeout must be an integer from 5000 to 600000 ms',
  '单样本超时覆盖必须是 5000–600000 毫秒的整数': 'Per-sample timeout override must be an integer from 5000 to 600000 ms',
  '置信度阈值必须在 0.5–1 之间': 'Confidence threshold must be between 0.5 and 1',
  '置信度阈值覆盖必须在 0.5–1 之间': 'Confidence threshold override must be between 0.5 and 1',
  '连续疑似轮数必须是 1–10 的整数': 'Consecutive suspected rounds must be an integer from 1 to 10',
  '连续疑似轮数覆盖必须是 1–10 的整数': 'Alert streak override must be an integer from 1 to 10',
  '历史保留天数必须是 1–365 的整数': 'History retention days must be an integer from 1 to 365',
  // Dubias protocol & sampling strategy
  '请求协议与取样策略': 'Protocol & Sampling Strategy',
  '控制上游接口协议、推理强度、服务等级与流式/并行/宽松取样行为。': 'Controls upstream API protocol, reasoning effort, service tier, and streaming, parallel, or relaxed sampling.',
  '接口协议': 'API Protocol',
  '自动': 'Auto',
  '自动模式下按站点平台推导协议；Gemini 原生协议需显式选择 Gemini API。': 'Auto derives protocol from the site platform; native Gemini requires selecting Gemini API explicitly.',
  '推理强度': 'Reasoning Effort',
  '留空表示不发送该参数': 'Leave empty to omit this parameter',
  '留空表示不发送推理参数': 'Leave empty to omit reasoning effort',
  '不发送': 'Omit',
  '点击预设填入，也可输入自定义值或 Gemini 数字预算（-1 / 0 / 正整数）。': 'Click a preset or enter a custom value or Gemini numeric budget (-1 / 0 / positive integer).',
  '服务等级': 'Service Tier',
  '默认': 'Default',
  '不发送服务等级参数。': 'Omits the service tier parameter.',
  '弹性低价档位，响应可能更慢。': 'Flexible lower-cost tier; responses may be slower.',
  '优先加速档位（Gemini 映射为 priority）。': 'Priority faster tier (mapped to priority on Gemini).',
  '极速档位（Gemini API 不支持）。': 'Ultrafast tier (unsupported on Gemini API).',
  '流式输出': 'Streaming Output',
  '通过 SSE 接收上游响应，搭配宽松模式可在凑满数字后提前结束。': 'Receives upstream responses over SSE; combines with relaxed mode to stop early once enough numbers arrive.',
  '并行请求': 'Parallel Requests',
  '同轮样本同时发送，仍受站点并发上限约束。': 'Sends round samples concurrently while respecting site concurrency limits.',
  '宽松模式': 'Relaxed Mode',
  '达到目标数字数时自动结束流式取样；非流式完整回复超出目标时裁剪多余数字。关闭后要求回复自然完整结束。': 'Stops streaming early once the target number count is reached, and trims excess numbers from complete non-streaming replies. Turn off to require natural full completion.',
  '接口协议覆盖': 'API Protocol Override',
  '推理强度覆盖': 'Reasoning Effort Override',
  '服务等级覆盖': 'Service Tier Override',
  '流式输出覆盖': 'Streaming Output Override',
  '并行请求覆盖': 'Parallel Requests Override',
  '宽松模式覆盖': 'Relaxed Mode Override',
  '清空为不发送': 'Clear to Omit',
  '开启': 'On',
  '已开启': 'Enabled',
  '协议': 'Protocol',
  '推理': 'Effort',
  '等级': 'Tier',
  '流式': 'Stream',
  '并行': 'Parallel',
  '宽松': 'Relaxed',
  '并行模式下将同时发起请求（仍受站点并发上限约束），失败时不会提前中止同轮其余样本。': 'Parallel mode dispatches all requests together (still limited by site concurrency) without aborting other samples early on failure.',
  '已开启流式与宽松模式，达到目标数字数后会提前结束流式取样。': 'Streaming and relaxed mode are enabled; stream stops early once the target count is reached.',
  '接口协议无效': 'Invalid API protocol',
  '接口协议覆盖无效': 'Invalid API protocol override',
  '推理强度必须是文本': 'Reasoning effort must be text',
  '推理强度最多 32 个字符': 'Reasoning effort must be at most 32 characters',
  '推理强度不能包含空白或控制字符': 'Reasoning effort cannot contain whitespace or control characters',
  '服务等级无效': 'Invalid service tier',
  '服务等级覆盖无效': 'Invalid service tier override',
  '流式输出开关无效': 'Invalid streaming output flag',
  '流式输出覆盖无效': 'Invalid streaming output override',
  '并行请求开关无效': 'Invalid parallel requests flag',
  '并行请求覆盖无效': 'Invalid parallel requests override',
  '宽松模式开关无效': 'Invalid relaxed mode flag',
  '宽松模式覆盖无效': 'Invalid relaxed mode override',
  'Gemini API 不支持 ultrafast 服务等级，请选择 default、flex 或 fast': 'Gemini API does not support the ultrafast service tier; choose default, flex, or fast.',
  'Gemini 推理强度需为 none、minimal、low、medium、high、xhigh 或数字预算': 'Gemini reasoning effort must be none, minimal, low, medium, high, xhigh, or a numeric budget.',
  'Gemini 推理预算不能超过 2147483647': 'Gemini reasoning budget must not exceed 2147483647',
  'Gemini 模型 ID 格式无效': 'Invalid Gemini model ID format',
  '上游返回错误事件': 'Upstream returned an error event',
  '上游返回空流': 'Upstream returned an empty stream',
  '模型拒绝了请求': 'The model refused the request',
};

for (const [source, target] of Object.entries(zhToEnSupplemental)) {
  if (!zhToEn[source]) {
    zhToEn[source] = target;
  }
}

const HAS_HAN_RE = /[\u3400-\u9fff]/;
const HAN_BLOCK_RE = /[\u3400-\u9fff]+/g;
const LATIN_OR_DIGIT_RE = /[A-Za-z0-9]/;
const TRANSLATABLE_ATTRS = ['placeholder', 'title', 'aria-label'] as const;
const SKIP_PARENT_SELECTOR = 'script, style, code, pre, kbd, samp, [translate="no"]';
const textNodeOriginalMap = new WeakMap<Text, string>();
const elementAttrOriginalMap = new WeakMap<Element, Map<string, string>>();

const CJK_PUNCT_TO_ASCII: Record<string, string> = {
  '，': ', ',
  '。': '. ',
  '：': ': ',
  '；': '; ',
  '！': '! ',
  '？': '? ',
  '（': '(',
  '）': ')',
  '【': '[',
  '】': ']',
  '“': '"',
  '”': '"',
  '‘': '\'',
  '’': '\'',
  '、': ', ',
};

const HAS_CJK_PUNCT_RE = /[，。：；！？（）【】“”‘’、]/;
function normalizeEnglishPunctuation(text: string): string {
  return text.replace(/[，。：；！？（）【】“”‘’、]/g, (ch) => CJK_PUNCT_TO_ASCII[ch] ?? ch);
}

function enforceStrictEnglish(text: string): string {
  const normalizedPunctuation = normalizeEnglishPunctuation(text);
  const strippedHan = normalizedPunctuation.replace(HAN_BLOCK_RE, ' ');
  const compacted = strippedHan.replace(/\s+/g, ' ').trim();
  if (!compacted) return 'Untranslated';
  if (!LATIN_OR_DIGIT_RE.test(compacted)) return 'Untranslated';
  return compacted;
}

function resolveStoredLanguage(): Language {
  const stored = localStorage.getItem(LANGUAGE_STORAGE_KEY);
  if (stored === 'zh' || stored === 'en') return stored;
  return 'zh';
}

let runtimeLanguage: Language = 'zh';

export function createTranslator(supplemental?: Record<string, string>) {
  const messages = supplemental ? { ...supplemental, ...zhToEn } : zhToEn;
  const phrases = Object.entries(messages).sort((a, b) => b[0].length - a[0].length);

  return (text: string, language: Language = runtimeLanguage, context?: EnumTranslationContext): string => {
    if (language === 'zh') return text;
    if (!text) return text;
    if (text === BRAND_CONFIG.names.short.zh) return brandText('en').shortName;
    if (text === BRAND_CONFIG.names.full.zh) return brandText('en').fullName;
    if (text === BRAND_CONFIG.taglines.functional.zh) return brandText('en').functionalTagline;
    if (text === BRAND_CONFIG.taglines.organization.zh) return brandText('en').organizationTagline;
    const contextual: Readonly<Record<string, string>> | undefined = context ? enumTranslationContexts[context] : undefined;
    if (contextual && Object.hasOwn(contextual, text)) return contextual[text];
    if (!HAS_HAN_RE.test(text)) return normalizeEnglishPunctuation(messages[text] ?? text);
    const exact = messages[text];
    if (exact) return normalizeEnglishPunctuation(exact);

    let translated = text;
    for (const [source, target] of phrases) {
      if (!source || source === target) continue;
      if (!translated.includes(source)) continue;
      translated = translated.split(source).join(target);
    }
    if (HAS_HAN_RE.test(translated)) return enforceStrictEnglish(translated);
    return normalizeEnglishPunctuation(translated);
  };
}

export const translateText = createTranslator();

export function formatMessage(source: string, values: Record<string, string | number>, translate: (text: string) => string = tr): string {
  return translate(source).replace(/\{(\w+)\}/g, (placeholder, key: string) => String(values[key] ?? placeholder));
}

export function tr(text: string, context?: EnumTranslationContext): string {
  return translateText(text, runtimeLanguage, context);
}

type I18nContextValue = {
  language: Language;
  setLanguage: (next: Language) => void;
  toggleLanguage: () => void;
  t: (text: string, context?: EnumTranslationContext) => string;
};

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({
  children,
  translate = translateText,
}: { children: React.ReactNode; translate?: typeof translateText }) {
  const [language, setLanguageState] = useState<Language>(() => {
    const resolved = resolveStoredLanguage();
    runtimeLanguage = resolved;
    return resolved;
  });

  useEffect(() => {
    runtimeLanguage = language;
    document.documentElement.setAttribute('lang', language === 'zh' ? 'zh-CN' : 'en');
  }, [language]);

  useEffect(() => {
    const root = document.body;
    if (!root) return;

    const shouldTranslateTextNode = (node: Text): boolean => {
      const parent = node.parentElement;
      if (!parent) return false;
      if (parent.closest(SKIP_PARENT_SELECTOR)) return false;
      if (parent.isContentEditable) return false;
      const value = node.nodeValue || '';
      if (!value.trim()) return false;
      if (!HAS_HAN_RE.test(value) && !HAS_CJK_PUNCT_RE.test(value) && language !== 'zh') return false;
      return true;
    };

    const processTextNode = (node: Text) => {
      if (!shouldTranslateTextNode(node)) return;
      const current = node.nodeValue || '';
      const stored = textNodeOriginalMap.get(node);
      if (!stored) {
        textNodeOriginalMap.set(node, current);
      } else {
        // 已翻译的 DOM 仍属于原中文源文案，语言切换不能把译文记成新源。
        const expected = translate(stored, 'en');
        if (current !== expected && current !== stored) {
          textNodeOriginalMap.set(node, current);
        }
      }
      const source = textNodeOriginalMap.get(node) || current;
      const next = translate(source, language);
      if (next !== current) {
        node.nodeValue = next;
      }
    };

    const processElementAttrs = (el: Element) => {
      if (el.closest(SKIP_PARENT_SELECTOR)) return;
      let attrMap = elementAttrOriginalMap.get(el);
      if (!attrMap) {
        attrMap = new Map<string, string>();
        elementAttrOriginalMap.set(el, attrMap);
      }

      for (const attr of TRANSLATABLE_ATTRS) {
        const current = el.getAttribute(attr);
        if (!current || !current.trim()) continue;
        const stored = attrMap.get(attr);
        if (!stored) {
          attrMap.set(attr, current);
        } else {
          const expected = translate(stored, 'en');
          if (current !== expected && current !== stored) {
            attrMap.set(attr, current);
          }
        }

        const source = attrMap.get(attr) || current;
        const next = translate(source, language);
        if (next !== current) {
          el.setAttribute(attr, next);
        }
      }
    };

    const walk = (node: Node) => {
      if (node.nodeType === Node.TEXT_NODE) {
        processTextNode(node as Text);
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return;

      const el = node as Element;
      processElementAttrs(el);
      for (const child of Array.from(el.childNodes)) {
        walk(child);
      }
    };

    walk(root);
    if (language !== 'en') {
      return;
    }

    const observer = new MutationObserver((records) => {
      for (const record of records) {
        if (record.type === 'characterData') {
          processTextNode(record.target as Text);
          continue;
        }

        if (record.type === 'attributes') {
          processElementAttrs(record.target as Element);
          continue;
        }

        if (record.type === 'childList') {
          for (const node of Array.from(record.addedNodes)) {
            walk(node);
          }
        }
      }
    });

    observer.observe(root, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: [...TRANSLATABLE_ATTRS],
    });

    return () => {
      observer.disconnect();
    };
  }, [language, translate]);

  const setLanguage = useCallback((next: Language) => {
    runtimeLanguage = next;
    setLanguageState(next);
    localStorage.setItem(LANGUAGE_STORAGE_KEY, next);
    document.documentElement.setAttribute('lang', next === 'zh' ? 'zh-CN' : 'en');
  }, []);

  const toggleLanguage = useCallback(() => {
    setLanguage(language === 'zh' ? 'en' : 'zh');
  }, [language, setLanguage]);

  const t = useCallback((text: string, context?: EnumTranslationContext) => translate(text, language, context), [language, translate]);

  const value = useMemo<I18nContextValue>(() => ({
    language,
    setLanguage,
    toggleLanguage,
    t,
  }), [language, setLanguage, toggleLanguage, t]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const value = useContext(I18nContext);
  if (!value) {
    throw new Error('useI18n must be used within I18nProvider');
  }
  return value;
}
