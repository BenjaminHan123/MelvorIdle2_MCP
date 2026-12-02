# Melvor Idle 2 Guide MCP

Ask your AI assistant how to find an item, plan a crafting goal, compare money-making methods, or check whether you can idle a fight in Melvor Idle 2. You can also share your skill levels and bank counts to see what you still need for a recipe.

## Get started

Use an AI assistant that supports remote MCP servers.

1. Open your assistant's MCP settings and add a server named **Melvor Idle 2 Guide**.
2. Choose **Streamable HTTP** and enter `https://melvoridle2guide.com/mcp`.
3. Enable the server and try one of the questions below in chat.

The hosted server needs no API key or sign-in. If your client can install from the Official MCP Registry, search for `com.melvoridle2guide/guide`. [Registry entry](https://registry.modelcontextprotocol.io/v0.1/servers/com.melvoridle2guide%2Fguide/versions/latest)

## What can I ask?

These questions work without sharing a save.

| I want to… | Try asking |
| --- | --- |
| Find an item or finish a quest step | “Where can I get Penril Herb? Link me to the guide.” |
| Find recipes that use a material | “Which recipes use Bug Dust? Show me the ingredient quantities, output and unlock requirements.” |
| Plan crafting or training | “How many materials do I need for three Copper Swords, and how much XP will I earn?” |
| Estimate drop odds | “What's the chance of getting at least one Silver Topaz Ring in 100 Golbin Ambusher kills?” |
| Work toward a GP goal | “If I already have the copper supplies, how much GP per hour can I make, and how long would 10,000 GP take?” |
| Check whether I can idle combat | “I have 400 max HP and the enemy can hit 101. Is it safe to idle with my Auto Eat settings? Ask me for any settings you need.” |

## Compare a recipe with my own progress

1. Open [My character](https://melvoridle2guide.com/character/#share-character) on the guide site. Choose your save folder, select a `.sav` file, paste the game's exported save string, or choose **Use saved guide character** if you already entered your progress on the site.
2. Select **Skills** and **Bank counts** for a recipe comparison. Review the preview, then copy or download the JSON and share it in your assistant's chat.
3. Ask “Using my shared progress, can I craft Copper Swords at my current level? I want three in my bank. What am I missing?”

Your browser reads the save on your device. The export includes only the fields you select and omits your character name, save ID, and original save.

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

The flags in the example allow the assistant to read skill progress and bank counts. Add `--share-totals` only if you also want to share total level and GP. At least one share flag is required to enable local save reading.

On Windows, the local server looks for offline and Steam saves under `%APPDATA%\Games By Malcs\Melvor Idle 2`. If it finds several, choose one by its last modified time when the assistant asks. If discovery finds nothing, or if you use another operating system, add `--save-file` and the absolute path to your `.sav` as two launch arguments. The decoder supports save formats 29–33, including saves from v0.11.7 and v0.11.8.

## Where the data comes from

This independent, read-only fan project uses published wiki pages, search data, recipes, XP thresholds, drop rates, and calculator presets from Melvor Idle 2 Guide. Guide answers and calculations follow the site's published data as it updates. [Melvor Idle 2 Guide](https://melvoridle2guide.com/) · [Guide API](https://melvoridle2guide.com/api/guide/v1/index.json)

## Develop and test

```sh
npm ci
npm test
npm run mcp:dev
```

The local HTTP endpoint is `http://127.0.0.1:8787/mcp`. In a second terminal, run `npm run mcp:smoke` to exercise the tools with both supported protocol versions. To check the hosted deployment, run `npm run mcp:smoke -- https://melvoridle2guide.com/mcp`.
