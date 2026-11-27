# Melvor Idle 2 Guide MCP

A read-only Model Context Protocol server for the Melvor Idle 2 wiki, calculators, and player progress comparisons. It is an independent fan project.

**Data source** — [Melvor Idle 2 Guide](https://melvoridle2guide.com/). The server reads the site's published [guide API](https://melvoridle2guide.com/api/guide/v1/index.json), [search index](https://melvoridle2guide.com/search-index.json), and public guide pages. Recipes, XP thresholds, drop rates, and calculator presets follow the website's published data.

## Connect to the hosted server

Set the transport to **Streamable HTTP** and the URL to `https://melvoridle2guide.com/mcp`. No sign-in or API key is required. The server's name in the Official MCP Registry is `com.melvoridle2guide/guide`.

Try asking your assistant to find the sources for Penril Herb, calculate the odds of a Silver Topaz Ring in 100 Golbin Ambusher kills, or plan the materials for three Copper Swords.

| Tool | Purpose |
| --- | --- |
| `search_wiki` | Find wiki entries and quest steps. Select `Action` or `Income route` to search calculator presets. |
| `get_wiki_entry` | Read an entry by ID, including source links, tables, and specific sections. |
| `calculate_xp` | Estimate actions, XP, time, and material shortages. |
| `calculate_drop` | Estimate drop probability, expected items, and GP. |
| `calculate_gp` | Compare net GP, hourly earnings, and time to a goal. |
| `check_idle_combat` | Check the Auto Eat damage margin and estimate food use. |
| `read_player_save` | Compare an explicitly shared player snapshot with a published recipe. |

## Share player progress

On the [My character page](https://melvoridle2guide.com/character/#share-character), select a save folder, a `.sav` file, or the game's exported save string. The browser decodes the save on your device. Choose the fields you want to share, then paste or attach the resulting JSON to the assistant conversation. The snapshot omits the character name, save UUID, and original save bytes.

### Find saves from a desktop MCP client

For a client that supports local stdio servers, clone this repository and run `npm ci` with Node.js 22.12 or newer. Point the client at the absolute path to `scripts/mcp-local.mjs`.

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

The flags enable `read_local_player_save` for the selected fields. Use `--share-totals` to include total level and GP. Windows discovery looks under `%APPDATA%\Games By Malcs\Melvor Idle 2` for `saves` and `steam\<SteamID>\saves`. When several saves are found, choose one by modification time. To use a specific save or a different operating system, add `--save-file` followed by the absolute path to your `.sav` file. The decoder supports save format versions 29–31.

## Develop and test

```sh
npm ci
npm test
npm run mcp:dev
```

The local HTTP endpoint is `http://127.0.0.1:8787/mcp`. In a second terminal, run `npm run mcp:smoke` to exercise the tools with both supported protocol versions. To check the hosted deployment, run `npm run mcp:smoke -- https://melvoridle2guide.com/mcp`.
