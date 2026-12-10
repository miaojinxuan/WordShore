# OOS 天翼云对象存储适配（部署时启用）

当前 `store.ts` 里的 OOS 适配段是占位抛错。部署时按以下步骤启用：

1. **控制台开通**：天翼云 → 对象存储（OOS/ZOS，以你账号可用产品为准）→ 创建 bucket（如 `wordshore-backup`）。
2. **安装 SDK**：在 `services/api` 执行（以天翼云官方 Node SDK 包名为准，控制台 SDK 下载页会给出）：
   ```bash
   npm i <天翼云OOS SDK 包名>
   ```
3. **改写 `src/backup/store.ts` 中的 `oosPut/oosGet`** 两个函数为 SDK 的 putObject/getObject 调用，key 固定 `backup-latest.json`。
4. **函数环境变量**（云函数控制台配置）：
   | 变量 | 说明 |
   |---|---|
   | `OOS_BUCKET` | bucket 名 |
   | `OOS_REGION` | 区域 |
   | `OOS_AK` / `OOS_SK` | 访问密钥（建议用函数绑定的角色权限而非明文 SK） |
5. 若暂不开通对象存储：文件兜底会把备份存到函数实例临时目录，**仅适合演示连调，不能当真实备份**（实例回收即失效）。演示期可以接受，README 中如实标注。

# 备选：表格式 KV

若函数计算产品自带 KV / 表格存储，把 `oosPut/oosGet` 改成对应 SDK 调用即可，接口签名不变（put(key, content) / get(key) -> string|null）。

> AI生成
