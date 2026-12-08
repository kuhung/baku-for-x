# SLOP 摘要留存与发布

`post_decisions` 是唯一长期存储位置。新增 `text_excerpt`（300 个 JS 字符单元）、`quoted_excerpt`（300）、`parent_excerpt`（200），均为非空字符串、默认空。仅 SLOP 写入摘要；已有非空摘要优先，重试或缺少上下文的更新不会覆盖它。申诉改为 ALLOW 时保留摘要。普通 ALLOW 不写入正文。

沿用 tweet_id 主键及 handle/verdict 索引，无需为摘要增加索引。每条 SLOP 最多新增 800 个字符单元；decision_logs 仍是 1,000 条滚动日志。容量裁剪保持只删除非 appealed 的 ALLOW，SLOP 与 appealed 不被裁剪；因此 maxPostDecisions 是软上限。同时 `savePostDecisions` 会按 6 小时节流清理超过 90 天的过期摘要（仅清空 `text_excerpt`、`quoted_excerpt`、`parent_excerpt`，保留 `verdict` 与判定元数据，不影响拦截缓存与三条 SLOP 升级共享黑名单逻辑）。若 SLOP 后来经普通重新判定成为非 appealed 的 ALLOW，该记录仍适用原有 ALLOW 裁剪规则。

摘要用于抽查，不能还原完整长文、图片或视频。迁移不回填历史正文；已有历史 SLOP 在没有新的 SLOP 写入时摘要为空。仍沿用原有可缓存 tweet_id 的准入规则。

## 迁移与核验步骤

生产 `wrangler.toml` 设置了 `SKIP_RUNTIME_SCHEMA_INIT=true`，必须先迁移再发布新版 Worker。运行时启用 schema 初始化的本地/其他环境会经 `PRAGMA table_info` 自动按缺失列迁移，重复执行安全。

1. 读取 `post_decisions` 现有列（Wrangler 3 默认连远端；Wrangler 4 需加 `--remote`）：

   ```sh
   npx wrangler d1 execute anti-slop-db --command 'PRAGMA table_info(post_decisions);'
   ```

2. **仅对上一步不存在的列**逐条执行对应 SQL（不要无条件重复执行 ALTER）：

   ```sql
   ALTER TABLE post_decisions ADD COLUMN text_excerpt TEXT NOT NULL DEFAULT '';
   ALTER TABLE post_decisions ADD COLUMN quoted_excerpt TEXT NOT NULL DEFAULT '';
   ALTER TABLE post_decisions ADD COLUMN parent_excerpt TEXT NOT NULL DEFAULT '';
   ```

   旧版 Worker 忽略新增字段，因此可先独立迁移。

3. 再读取 `PRAGMA table_info(post_decisions);` 确认三列存在。执行 `npm test`，通过后运行 `npx wrangler deploy`。
4. 发布后用自然产生的新判定核验摘要写入：

   ```sql
   SELECT tweet_id, handle, verdict, source, reason, text_excerpt, quoted_excerpt, parent_excerpt
   FROM post_decisions
   WHERE verdict = 'SLOP'
   ORDER BY updated_at DESC LIMIT 20;
   ```

回滚 Worker 无需删除新增列；保留已有审核资料。
