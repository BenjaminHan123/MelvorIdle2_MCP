# Melvor Idle 2 Guide MCP

**English** · [简体中文](./README.zh-CN.md)

Ask your AI assistant how to find an item, train a skill, plan a crafting goal, compare money-making methods, or check whether you can idle a fight in Melvor Idle 2. You can share skill levels and bank counts to plan from your current progress.

- **Zero-install & cross-platform** — Connect via remote Streamable HTTP (`https://melvoridle2guide.com/mcp`) from Windows, macOS, Linux, web, or mobile AI clients. No local runtime, API key, or sign-in required.
- **Zero game file modifications** — Strictly read-only. Never injects DLLs, patches game files, or alters your save. Even optional local save reading only inspects `.sav` files you explicitly authorize.
- **Live-synced across updates** — Fetches live data from `melvoridle2guide.com` on each call (`cache: 'no-store'`) rather than relying on stale bundled snapshots, surfacing Steam build verification status and source links.

## Get started

Use an AI assistant that supports remote MCP servers.

1. Open your assistant's MCP settings and add a server named **Melvor Idle 2 Guide**.
2. Choose **Streamable HTTP** and enter `https://melvoridle2guide.com/mcp`.
3. Enable the server and try one of the questions below in chat.

The hosted server needs no API key or sign-in. If your client can install from the Official MCP Registry, search for `com.melvoridle2guide/guide`. [Registry entry](https://registry.modelcontextprotocol.io/v0.1/servers/com.melvoridle2guide%2Fguide/versions/latest)

See the [connection guide](https://melvoridle2guide.com/mcp-guide/) for setup help. The [local desktop option](#read-saves-directly-from-a-desktop-assistant) is useful if you want to read a save directly.

## What can I ask?

These questions work without sharing a save.

| I want to… | Try asking |
| --- | --- |
| Decide what to do next | “I have Smithing 5, Mining 8 and 20 Copper Ore. What should I do next? Include the first step and how long it takes.” |
| Find an item or finish a quest step | “Where can I get Penril Herb? Link me to the guide.” |
| Check an upgrade | “What items and how much GP do I need for Rune Boots (u)?” |
| Compare equipment | “Compare the Wizard Armour sets. Which pieces can I equip at Magic 20 and Defence 10?” |
| Check a shop exchange | “How many Agility Marks do I spend for one purchase of Balancing Cheat Sheets, and how many sheets do I get?” |
| Find recipes that use a material | “Which recipes use Bug Dust? Show me the ingredient quantities, output and unlock requirements.” |
| Plan a crafting goal | “How many materials do I need for three Copper Swords, and how much XP will I earn?” |
| Plan training to a level | “I have Smithing 5, Mining 8 and 20 Copper Ore. How should I train to Smithing 7, and how long will training and gathering take?” |
| Estimate drop odds | “What's the chance of getting at least one Silver Topaz Ring in 100 Golbin Ambusher kills?” |
| Work toward a GP goal | “If I already have the copper supplies, how much GP per hour can I make, and how long would 10,000 GP take?” |
| Check whether I can idle combat | “I have 400 max HP and the enemy can hit 101. Is it safe to idle with my Auto Eat settings? Ask me for any settings you need.” |

## Find a specific item or section

Ask in English or Simplified Chinese. If you call the tools directly, `search_wiki` accepts a name or item ID. Choose `Item` for a single item or `Guide` for a series comparison. Use the returned `type` and `id` with `get_wiki_entry`.

For example, call `get_wiki_entry` with the following arguments to see the materials and GP cost of an upgrade.

```json
{
  "type": "Item",
  "id": "rune-boots-u",
  "section": "sources-and-drops"
}
```

Omit `section` to see the outline. Use the section IDs it lists, such as `stats` or `uses`. For more results, pass `blocks.nextOffset` as `offset` with the same item and section until it returns `null`. Keep the full source URL, including the fragment after `#`, to open the correct item on a shared page.

When `verification.status` is `pending`, check `verification.pendingReason` before relying on a figure. A missing probability does not guarantee a drop. Set `language` to `zh-Hans` to request Simplified Chinese. Guide facts and calculator inputs come from the same English sources for both languages. `get_wiki_entry` keeps English evidence (`language: "en"`, `sourceUrl`) and adds `terms` from the game language pack, `localizedUrl` where available and `zh` labels for matched Mastery Guild rows. Use the returned labels when writing a Chinese answer.

## Plan with my own progress

1. Open [My character](https://melvoridle2guide.com/character/#share-character) on the guide site. Choose your save folder, select a `.sav` file, paste the game's exported save string, or choose **Use saved guide character** if you already entered your progress on the site.
2. Select **Skills** and **Bank counts**. Review the preview, then copy or download the JSON and share it in your assistant's chat.
3. Ask “Based on my levels and bank, what should I do next? Give me three options and explain your first choice.”

`recommend_next_steps` compares routes to the next level without requiring a target. With Smithing at the start of level 5, Mining 8 and 20 Copper Ore, one option is to mine 22 more ore and smelt 42 bars to reach Smithing 6. At base rates this takes about 3 minutes 9 seconds, including mining.

Each option starts with the same inventory. Pick one and update your progress before asking again. The ranking favors early tutorial milestones and routes that use your stock. Check quest requirements and equipment separately. Skills that need a timed XP sample are listed under `skipped.needsSample`.

For direct calls, pass your shared JSON as `snapshot` or enter the levels and counts yourself. The default is up to three options. Set `limit` from 1 to 5.

```json
{
  "levels": { "smithing": 5, "mining": 8 },
  "bank": { "copper-ore": 20 }
}
```

Your browser reads the save on your device. The export includes only the fields you select and omits your character name, save ID, and original save. Share only the reviewed JSON with your assistant. The hosted server cannot open files on your computer.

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

The flags in the example allow the assistant to read skill progress and bank counts. Add `--share-totals` to share total level and GP together. At least one share flag is required to enable local save reading. With the save selected, the assistant can call `read_local_player_save` with `{"recommend":{}}` to compare next steps on your device, or use `skillPlan` for a specific goal.

On Windows, the local server looks for offline and Steam saves under `%APPDATA%\Games By Malcs\Melvor Idle 2`. If it finds several, choose one by its last modified time when the assistant asks. If discovery finds nothing, or if you use another operating system, add `--save-file` and the absolute path to your `.sav` as two launch arguments. The decoder supports save formats 29–34, including saves from v0.11.7 through v0.11.9.

## Choose the progress to share in 1.7.0

Ask “What should I keep for my active quest? Which Guild tasks are nearly done?” Share quests, bank and Mastery Guild for that question. Share Slayer to check remaining kills or Agility to compare technique levels with course requirements.

The browser offers 12 groups. Local stdio leaves save access off by default. Add one launch flag per group. Use `--share-all` only if you want the assistant to receive every supported group.

- `--share-skills`, `--share-bank`, `--share-totals` (total level and GP)
- `--share-currencies` (including GP), `--share-quests`, `--share-astrology`, `--share-agility`
- `--share-mastery-guild`, `--share-slayer`, `--share-pets`, `--share-bonfire`, `--share-loadout`

The original three groups still work. Results use `guidance` for matched goals. Training plans set aside known hand-ins for active quests before using bank stock. The catalog covers 17 main quests. Guild suggestions compare reported counters, up to ten per skill. Check equipment and additional unlock conditions in game. Failed optional sections appear in `unavailableGroups` when authorized. Unshared or missing progress stays unknown.

## Where the data comes from

This independent, read-only fan project uses published wiki pages, search data, recipes, XP thresholds, drop rates, and calculator presets from Melvor Idle 2 Guide. Guide answers and calculations follow the site's published data as it updates. [Melvor Idle 2 Guide](https://melvoridle2guide.com/) · [Guide API](https://melvoridle2guide.com/api/guide/v1/index.json)

## Develop and test

```sh
npm ci
npm test
npm run mcp:dev
```

The local HTTP endpoint is `http://127.0.0.1:8787/mcp`. In a second terminal, run `npm run mcp:smoke` to exercise the tools with both supported protocol versions. To check the hosted deployment, run `npm run mcp:smoke -- https://melvoridle2guide.com/mcp`.

## License

The source code in this repository is licensed under the [MIT License](./LICENSE).

This license covers **only the code in this repository**. Website prose, structured guide data, and branding on `melvoridle2guide.com` remain separate. *Melvor Idle 2* and its game assets belong to Games by Malcs / Jagex. This is an independent fan project with no affiliation with Games by Malcs or Jagex.
