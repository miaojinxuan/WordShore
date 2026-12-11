# OOS 天翼云对象存储适配

当前 `src/backup/store.ts` 只实现本地文件存储，供 standalone 或明确配置持久目录的自定义 runtime 使用。普通函数环境没有持久存储时，备份接口返回 503；不会回退到系统临时目录。

## 接入步骤

1. 在天翼云控制台开通对象存储（OOS/ZOS，以账号实际产品为准），创建专用 bucket。
2. 按天翼云官方 Node.js SDK 文档安装依赖，包名和认证方式以控制台文档为准，不要猜测 SDK 名称。
3. 在 `src/backup/store.ts` 适配三个位置：
   - `storageConfigured()`：识别正式 OOS 配置；
   - `putBackup(key, content)`：调用 putObject；
   - `getBackup(key)`：调用 getObject，未找到时返回 `null`。
4. 保留现有路由的鉴权、2MB 限制、JSON 结构校验和存储键派生逻辑。key 形如 `backup-<HMAC-SHA256(服务端口令, clientId) 前 24 位>.json`，不要改回所有安装共用的 `backup-latest.json`，也不要改回明文 clientId 键（仅知他人安装标识即可越权读写）。
5. 配置环境变量（以实际 SDK 为准）：

| 变量 | 说明 |
|---|---|
| `OOS_BUCKET` | 专用 bucket |
| `OOS_REGION` | 区域 |
| `OOS_AK` / `OOS_SK` | 仅在 SDK 需要时使用；优先绑定函数角色和最小权限，不把密钥写进源码 |

## 验收要求

- 使用至少两个不同 `x-wordshore-client` 上传，确认对象 key 和读取结果互相隔离。
- 重启函数实例后仍能读取备份，才能称为持久化成功。
- 模拟无权限、网络失败和不存在对象，确认接口返回明确错误而非伪报成功。
- 不在日志、响应、截图或文档中输出访问密钥和同步口令。

若改用函数计算自带 KV/表格存储，同样适配上述三个存储入口，路由协议无需变化。

> AI生成
