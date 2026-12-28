# 全局提示词（dsh-global-prompt）

[![License: MITNC-1.0](https://img.shields.io/badge/License-MITNC--1.0-red.svg)](https://github.com/the-shop/mitnc/blob/main/LICENSE)

给 DeepSeek Harness 增加一段由你维护的全局系统提示词。它适用于当前配置档案里的所有会话和子代理，不影响其他配置档案。

## 环境要求

本插件要求 DeepSeek Harness `^0.4.0-rc.1`（`engines.dsh`）。升级到 DSH 0.4 后请使用本版本（1.0.1）插件；旧版 1.0.0 只声明了 `^0.3.0-rc.5`，会被 0.4 运行时以版本不兼容拒绝加载。

## 使用方法

1. 打开 **设置 → 全局提示词**；也可以在 **插件** 里打开 **全局提示词** 的详情页，点击 **配置**。
2. 打开「启用全局提示词」开关，在「提示词内容」里写下希望模型长期遵守的指令。
3. 点击 **保存**。内容保存到当前配置档案，并从下一次模型请求开始生效；已有会话会在下一步收到更新，新会话从一开始就带有它。

关闭开关或清空内容并保存后，模型会收到「旧指令不再适用」的提示。配置为只读时页面会说明不可保存。

## 行为说明

- 提示词作为名为 `global-prompt` 的系统提示词段落追加在最后（顺序 `10250`），位于内置指导、工具说明和部署人设后缀之后。
- 内容按纯文本处理：双花括号 `{{...}}` 等符号原样保留，不做变量替换。
- 只影响当前档案中加载了本插件的会话；不会修改会话日志或会话标题，提示词更新会作为普通的系统提示词更新记录在会话里。
- 提示词会随每次模型请求发送给当前使用的模型提供商；请不要写入密码、密钥或其他敏感信息。
- 配置项为 `enabled`（默认 `true`）与 `prompt`（默认空字符串），二者均为可热更新的易变字段，无需重启。空字符串或关闭开关时不会发送任何指令。
- 卸载或停用插件后，该段落不再注册；已记录过提示词的会话会收到撤回通知。

## 打包说明

为了让本地目录可直接链接运行，`vendor/` 内置了 `@deepseek-ai/schemastery` 3.20.0 与 `@deepseek-ai/cosmokit` 1.10.0 的 MIT 许可副本（仅调整了彼此间的相对导入路径），许可文本见 `vendor/*-LICENSE`。

## 许可证

本项目原创代码采用 **MIT + NO CLAUDE License（MITNC-1.0，`LicenseRef-MITNC-1.0`）**，完整条款见 [LICENSE](LICENSE)。它基于 MIT 风格条款，但对 Anthropic, PBC 及其关联方、代表其行事的个人与自动化系统保留全部权利并排除在授权范围之外；这是 source-available 许可证，不是 OSI 认可的开源许可证。

`vendor/` 中随附的 `@deepseek-ai/schemastery` 与 `@deepseek-ai/cosmokit` 属于第三方作品，继续适用各自原有的 MIT 许可证，例外条款不改变其原始授权；详见 `vendor/schemastery-LICENSE` 与 `vendor/cosmokit-LICENSE`。

## 开发与测试

仓库目录本身就是可直接链接安装的插件包，无需构建。自带两组逻辑测试：

```bash
node test/host.test.mjs
node test/client.test.mjs
```

Host 测试覆盖配置 schema、系统提示词段落注册、启用/停用与字面量文本；Client 测试用轻量 hook 运行时覆盖编辑、保存、失败重试、外部变更冲突、只读与中英文文案。它们不替代真实浏览器的视觉与可访问性检查。
