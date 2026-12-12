# NOTICE · 第三方素材、许可与数据边界说明

> 本文件说明词岸（WordShore）内置词库的构成、外部数据来源与许可、真题边界与字段语义，以及运行时第三方依赖。内容工程与许可披露口径以本文件为准。

## 1. 内置词库构成（共 1000 条）

| 部分 | 数量 | 来源 | 字段口径 |
|---|---|---|---|
| 原有教学词条 | 142 | 作者与 TeleAgent 协作编写的教学词条 | 音标、词性、释义、例句、题型标签、出处、近义词（syn）、词根助记（root）、高频搭配（coll） |
| 开放词库词条 | 858 | KyleBing/english-vocabulary 四级词库（见下） | 音标、释义、英文释义、例句、搭配（coll）、同根/派生词（rel）；`root` 一律留空 |

导入脚本与来源校验逻辑见 `apps/shell/tools/import-words.cjs`（仅用 Node.js 内置模块，可复现；保留原有 142 条的原始 `W(...)` 调用）。

## 2. 开放词库来源与许可

- 仓库：<https://github.com/KyleBing/english-vocabulary>
- 许可：**BSD-3-Clause**（全文见文末附录）
- 固定提交：`731240a848dca14e2cf17510f384312b788863c1`
- 数据文件：`full_line_jsonl/full/正序/四级.jsonl`
- Git blob：`029a4494ca12779bb762d9de2b34c67ebb43c9d8`
- 文件字节：18,535,901
- 文件 SHA-256：`65dab88fee4eca12f4bcefd02b1a31a506f4d1cf8a6d46ffc6a46db3d635df59`
- 核验方式：SSH 稀疏检出（`--depth 1 --filter=blob:none --sparse`，`core.autocrlf=false`）后按 `blob <长度>\0<内容>` 重新计算 Git blob 哈希，与 Tree API 记录一致方才导入。
- 词条选择：按源文件词序分 858 个连续区间选取，字段覆盖见 `data/words.js` 头部注释与导入报告（音标/释义/例句 100%，搭配 89.6%，同根/派生词 85.5%）。

## 3. 真题边界声明（重要）

- **本作品不包含、也未声称内置任何已授权的历年真题原题或原句。**
- 例句来源：原有 142 条为贴合考题语境编写的**教学典型句**；新增 858 条的例句与译文直接来自上述开放词库，**不标注为真题**。
- 出处标注口径仅三种：`考纲核心词` / `高频词表` / `KyleBing 四级开放词库`。
- README 中的「真题原句逐条核验替换排在 12.15 排期」为赛程待办，截至本文件更新**尚未实施**；实施后须逐条注明真题年份与卷别，并同步更新本节。

## 4. 字段语义边界

- `tag`（high/read/listen/write/trans）仅表示**学习分组入口**，不代表官方题型统计；开放词库词条统一置于 `read` 分组。
- `root` 为语言学词根拆解（仅原有词条收录，共 8 条），**不与派生词混写**；`rel` 为同根/派生词（来自开放词库），两者在学习卡「记忆法」页签中分别标注，不互相冒充。
- 听写会话、撤销快照等运行时状态仅存本机，不涉及第三方素材。

## 5. 运行时第三方依赖

| 依赖 | 用途 | 许可 |
|---|---|---|
| hono ^4（`services/api`） | 云函数路由 | MIT |
| cross-env ^7（`services/api` devDependency） | 跨平台环境变量 | MIT |
| tsx ^4（`services/api` devDependency） | 本地 dev 运行 | MIT |
| typescript ^5（`services/api` devDependency） | 类型检查与构建 | Apache-2.0 |
| electron ^33 / electron-packager ^17（`desktop` devDependency） | 桌面 exe 外壳与打包工具（Chromium + Node 运行时随 exe 分发，H5 内核零依赖不变） | MIT；Chromium 及捆绑第三方许可全文见包内 `LICENSES.chromium.html` |
| 霞鹜文楷（LXGW WenKai）webfont | 联网加载的手写字体 CDN；断网回退系统楷体 | 以字体项目官方发布为准 |
| `@dcloudio/uni-webview-js` 1.5.2 | uni-app web-view 通信桥（CDN 引入） | 以 DCloud 官方发布为准 |

H5 学习内核本体零依赖（原生 HTML/CSS/JS），上述 CDN 资源均不阻塞离线使用。

## 5.1 设计参考（非代码拷贝）

「长难句精析」模块（`js/sentence.js` 与云函数 `ai.ts` 的分析 schema）的两层标注模型
（成分层 + 从句层正交、成分/从句类型枚举、逐字拼接校验、降级策略）参考了开源项目
water0523/kaoyan-sentence-analyzer 的设计思路（MIT License），代码为词岸独立实现，
未直接复制其源码；其内置的 ECDICT 词典数据未被采用。参考链接：
<https://github.com/water0523/kaoyan-sentence-analyzer>

## 6. 隐私与数据边界

- 学习数据默认仅存本机浏览器 localStorage；云备份为可选增强，需用户在原生设置页主动启用并配置云端。
- 云端备份按 `HMAC-SHA256(服务端口令, 安装标识)` 派生存储键隔离；口令仅存原生本地存储，不写入源码、网址或文档。
- 云端 AI 限流按口令分桶计数；未配置 LLM 时接口 503 并 `degrade:local`，App 使用本地规则讲解。

---

## 附录：BSD 3-Clause 许可全文

```text
BSD 3-Clause License

Copyright (c) 2022-2026, KyleBing

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this
   list of conditions and the following disclaimer.

2. Redistributions in binary form must reproduce the above copyright notice,
   this list of conditions and the following disclaimer in the documentation
   and/or other materials provided with the distribution.

3. Neither the name of the copyright holder nor the names of its
   contributors may be used to endorse or promote products derived from
   this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```

> 本仓库已按上述条款保留版权声明与本许可全文。

---

> AI生成（结构编排与措辞）；许可文本与来源事实为逐条核验结果。

> AI生成
