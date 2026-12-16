# Melvor Idle 2 Guide MCP

Ask your AI assistant how to find an item, train a skill, plan a crafting goal, compare money-making methods, or check whether you can idle a fight in Melvor Idle 2. You can share skill levels and bank counts to plan from your current progress.

## Get started

Use an AI assistant that supports remote MCP servers.

1. Open your assistant's MCP settings and add a server named **Melvor Idle 2 Guide**.
2. Choose **Streamable HTTP** and enter `https://melvoridle2guide.com/mcp`.
3. Enable the server and try one of the questions below in chat.

The hosted server needs no API key or sign-in. If your client can install from the Official MCP Registry, search for `com.melvoridle2guide/guide`. [Registry entry](https://registry.modelcontextprotocol.io/v0.1/servers/com.melvoridle2guide%2Fguide/versions/latest)

## 简体中文

在 AI 助手中添加 `https://melvoridle2guide.com/mcp`，传输方式选择 **Streamable HTTP**。连接后可以直接问「铜锭怎么获得？」或「锻造 5 级、采矿 8 级，库存有 20 个铜矿石，练到锻造 7 级要多少时间和材料？」。[中文接入指南](https://melvoridle2guide.com/zh/mcp-guide/)

`search_wiki` 支持中文查询。直接调用工具时，可传入 `language: "zh-Hans"`。攻略优先返回已发布的中文原文，英文来源会标注为 `en`。`plan_skill_training` 接受 `锻造` 等中文技能名，物品和配方 ID 沿用搜索返回的值。

要使用自己的进度，在「我的角色」选择需要分享的技能和库存，确认 JSON 后再交给助手。桌面助手也可通过本地 stdio 读取授权的存档。[我的角色](https://melvoridle2guide.com/zh/character/#character-sharing) · [本地 stdio 配置](#read-saves-directly-from-a-desktop-assistant)

## What can I ask?

These questions work without sharing a save.

| I want to… | Try asking |
| --- | --- |
| Find an item or finish a quest step | “Where can I get Penril Herb? Link me to the guide.” |
| Find recipes that use a material | “Which recipes use Bug Dust? Show me the ingredient quantities, output and unlock requirements.” |
| Plan a crafting goal | “How many materials do I need for three Copper Swords, and how much XP will I earn?” |
| Plan training to a level | “I have Smithing 5, Mining 8 and 20 Copper Ore. How should I train to Smithing 7, and how long will training and gathering take?” |
| Estimate drop odds | “What's the chance of getting at least one Silver Topaz Ring in 100 Golbin Ambusher kills?” |
| Work toward a GP goal | “If I already have the copper supplies, how much GP per hour can I make, and how long would 10,000 GP take?” |
| Check whether I can idle combat | “I have 400 max HP and the enemy can hit 101. Is it safe to idle with my Auto Eat settings? Ask me for any settings you need.” |

## Plan with my own progress

1. Open [My character](https://melvoridle2guide.com/character/#share-character) on the guide site. Choose your save folder, select a `.sav` file, paste the game's exported save string, or choose **Use saved guide character** if you already entered your progress on the site.
2. Select **Skills** and **Bank counts**. Review the preview, then copy or download the JSON and share it in your assistant's chat.
3. Ask “Using my shared progress, plan Cooking to level 30. Show me which fish to cook, what I’m missing and how long cooking and fishing will take.”

Your browser reads the save on your device. The export includes only the fields you select and omits your character name, save ID, and original save.

`plan_skill_training` uses the same action data and calculations as the [web skill planner](https://melvoridle2guide.com/tools/xp-calculator/?mode=skill#xp-mode). It suggests routes for 15 skills and accounts for materials from your bank and earlier stages. For Ranching, Hunting and the eight combat skills, give a timed XP sample and any supplies you spent. If a shortage has no modeled source, provide its measured units per hour for a complete time estimate.

### Read saves directly from a desktop assistant

If your desktop assistant supports local **stdio** MCP servers, you can authorize it to read a save on your computer and skip the export step. Install Node.js 22.12 or newer and run these commands.

```sh
git clone https://github.com/BenjaminHan123/MelvorIdle2_MCP.git
cd MelvorIdle2_MCP
npm ci
```

Add the following to your client's MCP configuration if it uses `mcpServers`. Replace the example path with the absolute path to your copy of the script. In clients with a setup form, use the same command and arguments.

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

The flags in the example allow the assistant to read skill progress and bank counts. Add `--share-totals` only if you also want to share total level and GP. At least one share flag is required to enable local save reading. With the save selected, the assistant can pass `skillPlan` to `read_local_player_save` to calculate a route on your device.

On Windows, the local server looks for offline and Steam saves under `%APPDATA%\Games By Malcs\Melvor Idle 2`. If it finds several, choose one by its last modified time when the assistant asks. If discovery finds nothing, or if you use another operating system, add `--save-file` and the absolute path to your `.sav` as two launch arguments. The decoder supports save formats 29–34, including saves from v0.11.7 through v0.11.9.

## Where the data comes from

This independent, read-only fan project uses published wiki pages, search data, recipes, XP thresholds, drop rates, and calculator presets from Melvor Idle 2 Guide. Guide answers and calculations follow the site's published data as it updates. [Melvor Idle 2 Guide](https://melvoridle2guide.com/) · [Guide API](https://melvoridle2guide.com/api/guide/v1/index.json)

## Develop and test

```sh
npm ci
npm test
npm run mcp:dev
```

The local HTTP endpoint is `http://127.0.0.1:8787/mcp`. In a second terminal, run `npm run mcp:smoke` to exercise the tools with both supported protocol versions. To check the hosted deployment, run `npm run mcp:smoke -- https://melvoridle2guide.com/mcp`.
