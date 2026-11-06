# ScrollMind AI v2.0 — 30 篇读完后生成下一批 30 篇

沿用原来的 ScrollMind AI UI，保留 30 篇免费离线 B1 阅读材料；部署到 Vercel 后，管理员解锁一次，读完当前批次 30/30，会自动使用 OpenAI API 生成新的 30 篇，保存到 Supabase，自动进入下一批。生成结果共享：其他读者只读取，不会重复付费生成。

## 请先知道

- **本地双击 `index.html`**：可继续阅读内置 30 篇，但不能调用 API。
- **部署到 Vercel**：网页和 `/api` 后端在同一个网站域名下。所有用户可读，**只有拥有管理员密码的你**才能触发付费生成。
- **生成触发条件**：当前 Batch 的 30 篇全部滚动阅读到底部（已读 30/30）。测验成绩不计入此条件；测验可另外完成。
- **生成数量**：一次恰好 30 篇，五个主题各 6 篇，英文 B1，每篇包含 4 个词汇和 2 道题。
- **费率**：OpenAI API 按 tokens 计费，与 ChatGPT 订阅不同。请在 OpenAI Platform 设置实际用量限制；数据库默认 24 小时最多新增 2 批。
- **阅读进度**：和 v1 一样存于浏览器 `localStorage`，换设备或清除网站数据不会自动同步。已生成文章永久存在 Supabase 数据库，直到手动删除。
- **内容可信度**：生成的是原创教学文章，非实时新闻或已事实核查的论文。延伸阅读链接是主题背景，不是逐条事实引用。

## 项目结构

```text
ScrollMind-AI-v2/
├── index.html           浏览器页面
├── style.css            电脑 / 手机 UI
├── content.js           初始 30 篇 B1 原创文章
├── app.js               阅读器、统计、批次、AI 管理员登录
├── api/
│   ├── auth.js          管理员登录/退出 (HttpOnly Cookie)
│   ├── batch.js         读取已经发布的 AI 文章
│   └── generate.js      仅管理员可触发：生成下一个 30 篇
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
4. 在 **Table Editor** 确认出现 `scrollmind_batches` 表，刚开始是空的，这是正常的。初始 30 篇在 `content.js`，不会重复存数据库。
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
6. 点击网页右上角 **「🔒 解锁 AI 续读」**，输入你刚设的 `ADMIN_PASSWORD`。成功后 30/30 会自动生成下一批；同一浏览器的管理员 Cookie 有效期最多 30 天，可手动退出。

### 如果自己有 Domain

项目 → **Settings → Domains → Add Domain** → 输入你拥有的域名（例：`read.example.com`）→ 在域名注册商 DNS 控制台填写 Vercel **实际提示**的 CNAME/A/TXT 记录 → 验证完成。之后更新 `main` 分支，Vercel 会重新部署到你的 Domain。

官方文档： https://vercel.com/docs/domains/working-with-domains/add-a-domain

## Step 5 — 测试「30/30 自动生成」

1. 使用网站阅读完当前 30 篇（滚动到底算已读；右侧会显示 30/30）。
2. 网站先请求 `GET /api/batch?number=2`：若 Batch 02 已生成，直接加载（0 API 生成费用）。
3. 如果还没有发布，且你已登录管理员，则调用 `POST /api/generate`。后端生成 3 组，每组 10 篇，共 30 篇。
4. 生成成功后，保存到 Supabase `scrollmind_batches`，显示 Batch 02、统计从 0/30 开始。每篇也包含中文词汇和测验。
5. 完成 Batch 02 的 30/30 后，会继续进入 Batch 03。浏览器可用阅读区上方的 Batch 下拉框返回以前阅读过的批次。
6. 普通访客不能付费生成，但可阅读管理员已经发布的后续批次。

**为避免请求中断，生成时尽量保持网页打开。** 如果服务器报错，请打开 Vercel → Project → Logs 检查；生成失败不会发布不完整批次。一次异常请求可能已经消耗部分 token，失败后数据库需要约 8 分钟才能恢复生成租约再次尝试。

## 费用控制和安全设计

- 默认在 Supabase SQL 中设置**滚动 24 小时最多创建 2 个全新批次**。这是服务端保护，不是前端伪造的计数；若想修改，编辑 `supabase/schema.sql` 中的 `>= 2` 并重新运行相应 SQL 函数。
- `OPENAI_API_KEY`、`SUPABASE_SECRET_KEY`、`ADMIN_PASSWORD`、`SESSION_SECRET` 全都只放 **Vercel Server Environment Variables**。
- 管理员密码验证后会设置 HttpOnly + Secure + SameSite=Strict Cookie；前端不保存密码。
- SQL 使用单次事务锁 / lease 防止一批被多个请求重复生成；30 篇全部通过格式检查后才发布。
- 不要把这个管理员密码转发给别人；它代表允许用你的 OpenAI API 额度花钱。
- 密码功能适合个人项目。正式面向公众运营时建议升级为 Supabase Auth + CAPTCHA/WAF + 更细的配额计费与账户管理。

## 常见问题

**1. 在电脑直接双击 index.html，30/30 没自动生成？** 预期行为。`file://` 页面不能运行 Vercel `/api` Functions。请发布到 Vercel。

**2. 网页显示 Database unavailable？** 核对 Supabase SQL 是否执行、URL 与 Secret Key 是否准确、Vercel 环境变量保存后是否重新 Deploy。

**3. OpenAI 返回 429？** 可能是 API 的 rate limit、余额或你的账户限制。登录 OpenAI Platform 查看项目限额。

**4. 为什么一个批次的生成要几分钟？** 一次包含 30 篇文章、120 个词汇解释和 60 道理解题，需要使用 3 次模型调用并验证所有内容。Vercel `api/generate.js` 设置了最长 300 秒（以平台计划实际限制为准）。

**5. 旧版 30 篇的阅读进度还在吗？** 如果浏览器、网站 Origin 和 localStorage Key 都相同，数据仍然使用 `scrollmind-ai-v1`；但从 `file://` 切到新的 HTTPS Domain 会改变 Origin，**本地记录不会自动转移**。旧离线记录会继续留在原浏览器本地文件 Origin 下。

**6. 可以让任何访客完成 30 篇就自动消费我的 API Key 吗？** 技术上能做，但公开接口容易被滥用。这版刻意采用管理员自动生成、新内容所有访客共享的方式，避免失控的 API 账单。
