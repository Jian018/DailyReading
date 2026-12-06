# ScrollMind AI v2.0 — 读完 30 篇后替换全部文章

新增 **English Journal**：邮箱和密码登录、私人英文日记、草稿恢复、AI 双语反馈、日历和历史记录。个人使用时在 Supabase 手动创建并确认账号，无需配置验证码邮件。现有文章、阅读进度与管理员功能保持原有行为。配置说明、上线步骤、改动清单和测试结果见 [English Journal implementation](docs/english-journal.md)。

沿用原来的 ScrollMind AI UI。读到底会停留在当前文章；点击 **Next Article → Confirm & Continue** 后才计入完成数量。进度按钮达到 `30/30` 后可用管理员密码生成下一套文章。生成成功后点击 **Open new daily set** 打开新文章。

当前 30 篇文章和已读记录都保存在同一个 Supabase 数据库中，因此不同手机打开同一网站时会看到同一套文章和同一个完成数量。

## 请先知道

- **本地双击 `index.html`**：可继续阅读内置 30 篇，但不能调用 API。
- **部署到 Vercel**：网页和 `/api` 后端在同一个网站域名下。所有用户可读，**只有在 30/30 后输入正确管理员密码**才能触发付费生成。
- **生成触发条件**：当前 30 篇全部滚动阅读到底部。切换文章、点击下一篇或做测验都不会增加已读数量。
- **生成数量**：一次恰好 30 篇，五个主题各 6 篇，英文 B1，每篇包含 4 个词汇和 2 道题。
- **费率**：OpenAI API 按 tokens 计费，与 ChatGPT 订阅不同。请在 OpenAI Platform 设置实际用量限制；数据库默认 24 小时最多新增 2 批。
- **跨设备同步**：当前文章和完成数量统一保存在 Supabase。收藏、生词、测验成绩、主题和阅读速度仍保留原有的浏览器本地行为。
- **内容可信度**：生成的是原创教学文章，非实时新闻或已事实核查的论文。延伸阅读链接是主题背景，不是逐条事实引用。

## 项目结构

```text
ScrollMind-AI-v2/
├── index.html           浏览器页面
├── style.css            电脑 / 手机 UI
├── content.js           初始 30 篇 B1 原创文章
├── app.js               阅读器、共享统计、文章替换和管理员确认
├── api/
│   ├── auth.js          本次重新生成的管理员验证
│   ├── batch.js         读取数据库中当前的 30 篇文章
│   ├── progress.js      跨设备同步真正读完的文章
│   └── generate.js      仅管理员可触发：替换全部 30 篇
├── lib/
│   ├── auth.js          服务端身份校验
│   ├── generator.js     OpenAI Responses API 和文章校验
│   └── storage.js       Supabase REST/RPC
├── supabase/schema.sql  数据库迁移 SQL
├── package.json
├── vercel.json
├── .env.example         环境变量名称，不能放真实密钥
└── README.md
```

## Step 1 — 新建 Supabase 项目 / 数据表

1. 登录 https://supabase.com/dashboard ，选择自己的项目（或者新建项目）。
2. 左侧 **SQL Editor** → **New Query**。
3. 打开项目里的 `supabase/schema.sql`，完整复制并执行（Run）。
4. 在 **Table Editor** 确认出现 `scrollmind_batches` 和 `scrollmind_read_progress` 两张表。网站第一次上线访问时，会自动把初始 30 篇写入数据库。
5. 打开 **Project Settings → API Keys**（不同新版界面名字可能为 API Keys）。复制 新版 `sb_secret_...` Secret Key，**此密钥只用于 Vercel 服务端环境变量**，绝对不能放到 HTML、JS 前端代码或者 GitHub。推荐使用新版 `sb_secret_...` 密钥；旧项目的 `service_role` JWT 仍可使用，但 Supabase 正在逐步淘汰旧版密钥。Supabase URL 是 `https://<project-ref>.supabase.co`。

数据库已经启用 RLS，不允许普通客户端直接访问这张表。文章通过自建 Vercel API 安全读取。

## Step 2 — 获取 OpenAI API Key

1. 访问 https://platform.openai.com/api-keys 并登录 OpenAI Platform。
2. 创建项目的 API Key，并确保该 API 项目已配置计费或可用额度。
3. **不要把 Key 发到聊天、放入 GitHub 或前端代码。**
4. 在 https://platform.openai.com/settings/organization/limits 查看或设置预算、速率等限制；生成会产生实际 API 使用费用。API Key 与 ChatGPT Plus/Pro 订阅不是同一套计费。

默认模型 `gpt-5.4-mini`，如 API 账号可用模型发生变化，可通过环境变量 `OPENAI_MODEL` 调整。

## Step 3 — 将文件上传到 GitHub

1. 在 https://github.com/new 创建新仓库：`scrollmind-ai`，建议 **Private**，但公开仓库也不能包含任何 Secret。
2. 上传解压后的整个项目里的文件及 `api`、`lib`、`supabase` 文件夹。
3. 保持 `index.html`、`vercel.json`、`package.json` 在仓库根目录（不要多包一层文件夹）。
4. `.env.example` 可以上传，但 **不能填入真实密钥**。`.env` 文件禁止提交。

## Step 4 — Vercel 上线

1. 访问 https://vercel.com/new ，选择 **Import Git Repository**，导入 `scrollmind-ai`。
2. Framework Preset 选 **Other**（静态网页 + Node.js Functions）。Root Directory 选仓库根目录，通常不需要 Build Command。
3. 在 Vercel Project → **Settings → Environment Variables** 加入下表。可在首次 Deploy 之前设置，或者设置后点 **Redeploy**。不要在前端添加 `NEXT_PUBLIC_`、`VITE_` 等前缀。

| 变量名 | 示例 / 说明 |
| --- | --- |
| `OPENAI_API_KEY` | OpenAI Platform API Key（机密） |
| `OPENAI_MODEL` | `gpt-5.4-mini` |
| `SUPABASE_URL` | `https://你的项目ref.supabase.co` |
| `SUPABASE_SECRET_KEY` | Supabase 新版 `sb_secret_...` Server Secret（机密） |
| `ADMIN_PASSWORD` | 你自己设置的一串 **至少 20 个字符** 的高强度管理员密码 |
| `SESSION_SECRET` | 一串 **至少 32 个字符** 的随机 secret，与管理员密码不同 |
| `MAX_BATCH_NUMBER` | 可不填；默认 999；超过则停止生成 |

4. 点击 **Deploy**。稍后得到 `https://<project>.vercel.app`，打开首页确认文章可滚动。
5. 打开 `https://<project>.vercel.app/api/auth`，未登录应该返回 `{"admin":false}`。
6. 打开网页，右侧按钮最初显示 `0/30` 且为灰色。页面右上角不再有管理员按钮。

### 如果自己有 Domain

项目 → **Settings → Domains → Add Domain** → 输入你拥有的域名（例：`read.example.com`）→ 在域名注册商 DNS 控制台填写 Vercel **实际提示**的 CNAME/A/TXT 记录 → 验证完成。之后更新 `main` 分支，Vercel 会重新部署到你的 Domain。

官方文档： https://vercel.com/docs/domains/working-with-domains/add-a-domain

## Step 5 — 测试「30/30 后重新生成」

1. 打开网站，先确认右侧按钮显示 `0/30`；不同手机打开同一网址时应看到相同数字。
2. 滚动到底或取消完成弹窗都不会增加数量。点击 **Next Article → Confirm & Continue**，数字才会变为 `1/30`。
3. 在 `30/30` 前，按钮一直为灰色，点击没有任何功能。
4. 读完全部 30 篇后，按钮变为 `30/30 · 重新生成所有文章`。
5. 点击按钮后才出现管理员密码框。输入 Vercel 中设置的 `ADMIN_PASSWORD`，后端生成 3 组、每组 10 篇，共 30 篇。
6. 生成成功后，新文章保存到 `scrollmind_batches` 并成为所有设备看到的当前文章；共享完成数量从 `0/30` 重新开始。
7. 用另一台手机重新打开网页，确认它看到同一套新文章和同一个完成数量。

**为避免请求中断，生成时尽量保持网页打开。** 如果服务器报错，请打开 Vercel → Project → Logs 检查；生成失败不会发布不完整批次。一次异常请求可能已经消耗部分 token，失败后数据库需要约 8 分钟才能恢复生成租约再次尝试。

## 费用控制和安全设计

连续语音训练、自定义文章和学习历史的启用步骤及真人语音验收清单见 [Pronunciation Training](docs/pronunciation.md)。

- 默认在 Supabase SQL 中设置**滚动 24 小时最多创建 2 个全新批次**。这是服务端保护，不是前端伪造的计数；若想修改，编辑 `supabase/schema.sql` 中的 `>= 2` 并重新运行相应 SQL 函数。
- `OPENAI_API_KEY`、`SUPABASE_SECRET_KEY`、`ADMIN_PASSWORD`、`SESSION_SECRET` 全都只放 **Vercel Server Environment Variables**。
- 管理员密码只在点击「重新生成所有文章」后验证；临时 HttpOnly Cookie 会在该次操作结束时清除，前端不保存密码。
- SQL 使用单次事务锁 / lease 防止一批被多个请求重复生成；30 篇全部通过格式检查后才发布。
- 不要把这个管理员密码转发给别人；它代表允许用你的 OpenAI API 额度花钱。
- 密码功能适合个人项目。正式面向公众运营时建议升级为 Supabase Auth + CAPTCHA/WAF + 更细的配额计费与账户管理。

## 常见问题

**1. 在电脑直接双击 index.html，为什么不能跨设备同步或重新生成？** `file://` 页面不能运行 Vercel `/api` Functions，也不能连接服务端数据库。请发布到 Vercel。

**2. 网页显示 Database unavailable？** 核对 Supabase SQL 是否执行、URL 与 Secret Key 是否准确、Vercel 环境变量保存后是否重新 Deploy。

**3. OpenAI 返回 429？** 可能是 API 的 rate limit、余额或你的账户限制。登录 OpenAI Platform 查看项目限额。

**4. 为什么一个批次的生成要几分钟？** 一次包含 30 篇文章、120 个词汇解释和 60 道理解题，需要使用 3 次模型调用并验证所有内容。Vercel `api/generate.js` 设置了最长 300 秒（以平台计划实际限制为准）。

**5. 为什么换手机后数量也一样？** 这是当前设计：已读完成记录由 `scrollmind_read_progress` 统一保存，所有设备共享同一个 `0/30–30/30` 进度。

**6. 普通访客读到 30/30 会自动消费 API 吗？** 不会。达到 30/30 只是启用按钮；仍必须点击按钮并输入正确管理员密码才会调用 OpenAI API。
