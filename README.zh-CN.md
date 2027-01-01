# Melvor Idle 2 Guide MCP

[English](./README.md) · **简体中文**

把 Melvor Idle 2 攻略站接入 AI 助手后，你可以直接问物品从哪里掉落、装备升级要花多少金币、怎样安排技能训练，或当前配置能否安全挂机。你也可以选择分享技能等级和库存，让助手按已有进度计算还缺多少材料。

- **免安装、跨平台即用** — 通过远程 Streamable HTTP（`https://melvoridle2guide.com/mcp`）直接接入，支持 Windows、macOS、Linux、网页端和移动端 AI 客户端，无需本地环境、登录或 API 密钥。
- **零修改游戏文件** — 纯只读服务，不注入 DLL、不替换或修改任何游戏文件，也不改动存档。即使启用可选的本地读档，也仅读取你主动授权的 `.sav` 文件。
- **实时同步，跨平台免维护** — 每次调用直连 `melvoridle2guide.com` 实时拉取最新数据（`cache: 'no-store'`），不依赖陈旧的离线快照；随站点同步 Steam 构建更新，并在返回中附带原文链接与核验状态。

## 快速接入

使用支持远程 MCP 服务的 AI 助手，按以下步骤连接。

1. 在助手的 MCP 设置中添加服务，名称填写 **Melvor Idle 2 Guide**。
2. 传输方式选择 **Streamable HTTP**，地址填写 `https://melvoridle2guide.com/mcp`。
3. 启用服务，在对话中试试下方的问题。

远程服务无需登录或 API 密钥。如果客户端支持从 [官方 MCP Registry](https://registry.modelcontextprotocol.io/v0.1/servers/com.melvoridle2guide%2Fguide/versions/latest) 安装，可以搜索 `com.melvoridle2guide/guide`。

更多设置说明见[中文接入指南](https://melvoridle2guide.com/zh/mcp-guide/)。想让桌面助手直接读取存档，可以使用[本地 stdio 配置](#本地-stdio-配置)。

## 可以问什么

以下问题无需分享存档。

| 目标 | 提问示例 |
| --- | --- |
| 决定下一步练什么 | 我锻造 5 级、采矿 8 级，有 20 个铜矿石。下一步建议做什么？先做哪一步，预计要多久？ |
| 查询物品或任务步骤 | Penril Herb 从哪里获得？附上对应攻略链接。 |
| 核对升级费用 | 升级 Rune Boots (u) 需要哪些材料？还需要多少 GP？ |
| 比较装备 | 对比 Wizard Armour 系列。魔法 20 级、防御 10 级时，我能穿哪些部件？ |
| 核对商店兑换 | 购买一次 Balancing Cheat Sheet 要花多少枚 Agility Mark？能拿到多少张？ |
| 反查材料用途 | 哪些配方会消耗 Bug Dust？列出材料用量、产出和解锁条件。 |
| 计算制作成本 | 制作三把铜剑需要多少材料，能获得多少经验？ |
| 规划技能训练 | 锻造 5 级、采矿 8 级，库存有 20 个铜矿石。练到锻造 7 级要多久？把采集时间也算进去。 |
| 估算掉率 | 击杀 100 次 Golbin Ambusher，至少获得一枚 Silver Topaz Ring 的概率是多少？ |
| 估算收益 | 铜制品原料已经备齐，每小时能赚多少 GP？赚到 10,000 GP 要多久？ |
| 判断挂机风险 | 我有 400 点生命上限，敌人最高伤害是 101。按我的自动进食设置能安全挂机吗？还缺哪些参数？ |

## 查询单件物品或指定章节

直接用中文或英文提问即可。手动调用工具时，先用 `search_wiki` 搜索物品名、关键词或完整物品 ID。查单件物品选 `Item`，查系列对比选 `Guide`。再将结果里的 `type` 和 `id` 原样传给 `get_wiki_entry`。

例如，要查升级 Rune Boots (u) 的材料和金币费用，可以给 `get_wiki_entry` 传入以下参数。

```json
{
  "type": "Item",
  "id": "rune-boots-u",
  "section": "sources-and-drops",
  "language": "zh-Hans"
}
```

省略 `section` 可以先查看目录。根据返回的章节 ID 选择 `stats` 查看属性、`uses` 查看用途。若 `blocks.nextOffset` 有值，将它作为下一次调用的 `offset`，保留相同的物品和章节，直到返回 `null`。引用来源时保留网址中 `#` 后面的部分，才能直接跳到系列页或分类页里的对应物品。

当 `verification.status` 为 `pending` 时，先查看 `verification.pendingReason`。概率缺失不能按必得计算。`language` 设为 `zh-Hans` 后，`get_wiki_entry` 会附上游戏简中术语表 `terms`、可用的中文攻略链接 `localizedUrl` 和匹配的公会任务行译文 `zh`。中英文共用英文攻略和计算器数据，`language: "en"` 和 `sourceUrl` 标明原文语言与出处。助手根据术语表组织中文回答。

## 按我的进度规划

1. 打开[我的角色](https://melvoridle2guide.com/zh/character/#share-character)，选择存档文件夹或 `.sav` 文件，也可以粘贴游戏导出的存档字符串，或使用已保存在攻略站的角色。
2. 勾选想分享的技能和银行库存。核对预览后，复制或下载 JSON，发给 AI 助手。
3. 试着问「基于我当前的物品数量和技能等级，下一步有何建议？给我三个选项，并说明为什么优先推荐第一项。」

`recommend_next_steps` 会比较各项技能升到下一级的路线，无需先指定目标。例如刚到锻造 5 级、采矿 8 级，已有 20 个铜矿石，可以再采集 22 个铜矿石，随后熔炼 42 个铜锭升到锻造 6 级。按基础速率估算，含采矿共约 3 分 9 秒。

每个选项都从同一份库存出发。选一项完成后，更新进度再问。排序优先考虑教程初期的解锁和能利用现有库存的路线。任务要求和装备条件需要另外确认。需要实测经验速率的技能会列在 `skipped.needsSample` 中。

直接调用时，可以把分享的 JSON 作为 `snapshot` 传入，也可以像下面这样手填等级和数量。默认最多返回 3 个选项，可用 `limit` 调整为 1 至 5 个。

```json
{
  "levels": { "smithing": 5, "mining": 8 },
  "bank": { "copper-ore": 20 },
  "language": "zh-Hans"
}
```

浏览器在你的设备上读取存档。导出的进度只包含你选中的数据，不包含角色名、存档 ID 或原始存档。只需分享核对过的 JSON。远程服务无法打开你电脑里的文件。

`plan_skill_training` 与[网页版技能规划器](https://melvoridle2guide.com/zh/tools/xp-calculator/?mode=skill#xp-mode)共用动作数据和计算逻辑，可为 15 项技能推荐路线，并计入银行库存和前面阶段的产出。规划牧场、狩猎和八项战斗技能时，请提供一段实测时间、获得的经验和消耗的补给。若缺少某种材料的采集模型，补充每小时实测产量即可估算总耗时。

## 本地 stdio 配置

如果桌面助手支持本地 **stdio**，可以授权它直接读取存档，省去每次导出进度的步骤。安装 Node.js 22.12 或更高版本，然后运行以下命令。

```sh
git clone https://github.com/BenjaminHan123/MelvorIdle2_MCP.git
cd MelvorIdle2_MCP
npm ci
```

如果客户端使用 `mcpServers`，可以参考以下配置。请把示例路径替换为本机脚本的绝对路径。使用表单配置时，按相同顺序填写命令和参数。

```json
{
  "mcpServers": {
    "melvor-guide-local": {
      "command": "node",
      "args": [
        "--experimental-strip-types",
        "C:/path/to/MelvorIdle2_MCP/scripts/mcp-local.mjs",
        "--share-skills",
        "--share-bank"
      ]
    }
  }
}
```

上面的配置允许读取技能进度和库存。只保留你愿意分享的参数。需要分享总等级和 GP 时，再添加 `--share-totals`。至少启用一个分享参数，才会提供 `read_local_player_save` 工具。

Windows 默认在 `%APPDATA%\Games By Malcs\Melvor Idle 2` 下查找离线及 Steam 存档。发现多个存档时，按最后修改时间选择。其他系统或未找到存档时，在 `args` 中依次追加 `--save-file` 和 `.sav` 文件的绝对路径，作为两个独立参数。选定存档后，助手可向 `read_local_player_save` 传入 `{"recommend":{},"language":"zh-Hans"}`，在本机比较下一步的选择。有明确目标时可传入 `skillPlan` 计算训练路线。

当前支持存档格式 29 至 34，包含游戏 v0.11.7 至 v0.11.9 的存档。

## 1.7.0 按需分享角色进度

想知道「当前任务要留哪些材料，哪些公会任务快做完了」，可以只分享任务、仓库和精通公会。分享屠杀者进度可以查还要击杀几只，分享灵巧进度可以对照技巧等级和赛道要求。

网页提供 12 组选项。本地 stdio 默认关闭存档读取，按需要添加启动参数。只有愿意把全部支持的分组交给助手时才使用 `--share-all`。

- 技能 `--share-skills`
- 仓库 `--share-bank`
- 总等级和金币 `--share-totals`
- 货币（含金币） `--share-currencies`
- 任务 `--share-quests`
- 星象学 `--share-astrology`
- 灵巧 `--share-agility`
- 精通公会 `--share-mastery-guild`
- 屠杀者 `--share-slayer`
- 宠物 `--share-pets`
- 篝火 `--share-bonfire`
- 配装 `--share-loadout`

旧版三组数据仍可使用。结果中的 `guidance` 展示可匹配的进度。练级规划先从库存预留当前任务的已知交付物，任务对照覆盖 17 个主线任务。公会建议按已分享的计数进度比较，每项技能最多取 10 条。装备和额外解锁条件仍需在游戏内确认。已授权但无法读取的可选分组会列入 `unavailableGroups`，未分享或缺失的进度保持未知。

## 数据来源

这是独立玩家维护的只读服务。物品、攻略、配方、经验表、掉率和计算器预设来自 [Melvor Idle 2 攻略站](https://melvoridle2guide.com/zh/)及其 [Guide API](https://melvoridle2guide.com/api/guide/v1/index.json)。主站更新已发布的数据后，后续查询会读取新版资料。

## 开发与测试

```sh
npm ci
npm test
npm run mcp:dev
```

本地 HTTP 服务地址为 `http://127.0.0.1:8787/mcp`。在另一个终端运行 `npm run mcp:smoke`，用两种协议模式验证工具。运行 `npm run mcp:smoke -- https://melvoridle2guide.com/mcp` 可验证线上服务。

## 开源协议与范围说明

本仓库源代码采用 [MIT 协议](./LICENSE) 开源。

该协议**仅适用于本仓库中的源代码**，不涵盖 `melvoridle2guide.com` 网站正文、结构化攻略数据与站点标识。*Melvor Idle 2* 游戏及其相关资源版权归 Games by Malcs / Jagex 所有。本项目为独立玩家维护的第三方工具，与 Games by Malcs 或 Jagex 无关联。
