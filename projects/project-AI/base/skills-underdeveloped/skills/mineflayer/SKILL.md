---
name: mineflayer
description: Build, debug, and extend Minecraft bots with Mineflayer (PrismarineJS). Use for MC bot creation, pathfinding, inventory, digging, plugins, auth, reconnect logic, and protocol or version troubleshooting. Prefer community solutions and official examples over inventing loops or untested workarounds.
---

# Mineflayer Skill for Minecraft Bot Development

Mineflayer is a high-level Node.js library (also usable from Python) for creating Minecraft bots. Official repo: https://github.com/PrismarineJS/mineflayer

Supports Minecraft 1.8 through 26.1 (latest as of 2026). Built on modular Prismarine packages (minecraft-protocol, minecraft-data, prismarine-physics, etc.).

Treat the bot as a **stateful Minecraft client**, not a collection of independent API calls.

## Core Principles

1. **Never invent solutions in a vacuum.** Always check official sources first.
2. **Prefer existing community code.** Search GitHub issues, Discord, examples/, and third-party plugins before writing new logic.
3. **Do not loop blindly.** If a dig/place/path fails or hangs, stop, inspect state, then consult FAQ or Discord rather than retrying forever.
4. **Version matters.** Always match or pin a supported server version. Wrong version causes protocol errors.
5. **Event-driven.** Most actions require the bot to be spawned. Use `bot.once('spawn', ...)` or `bot.on('spawn', ...)`.
6. **Root-cause over workarounds.** Fix the correct layer; do not paper over protocol or server issues with application-level hacks.

## Layered Mental Model

Think in layers. A failure in a lower layer cannot be fixed by changing higher-layer code.

1. **Minecraft Server / Proxy** — protocol, auth, permissions, anti-cheat, spawn protection, resource packs, transfers (Velocity/Bungee).
2. **Protocol & Data** — minecraft-protocol, minecraft-data, prismarine-nbt, prismarine-chunk. Packet/version/NBT/chunk errors live here.
3. **Mineflayer Core** — bot lifecycle, entities, blocks, inventory, dig/place, chat, physics, health.
4. **Plugins** — pathfinder, collectblock, auto-eat, pvp, statemachine, armor manager, viewer, etc.
5. **Application** — your goals, state machines, commands, logging, recovery, Discord/web integrations.

Always ask: “Which layer actually owns this failure?”

## Quick Start Pattern

```js
const mineflayer = require('mineflayer')

const bot = mineflayer.createBot({
  host: 'localhost',
  username: 'Bot',           // offline: any name; microsoft: email or identifier
  auth: 'offline',           // or 'microsoft'
  // version: '1.20.4',      // only if auto-detect fails
  // port: 25565,
  // hideErrors: true,       // avoid during development
  // checkTimeoutInterval: 300 * 1000  // for laggy servers
})

bot.on('spawn', () => {
  console.log('Spawned as', bot.username)
})

bot.on('chat', (username, message) => {
  if (username === bot.username) return
  bot.chat(message)
})

bot.on('kicked', console.log)
bot.on('error', console.log)
bot.on('end', () => console.log('Disconnected'))
```

## Essential Architecture

- Bot is an EventEmitter + plugins.
- World = chunks → `bot.blockAt(pos)`, `bot.findBlocks(...)`.
- Entities in `bot.entities` / `bot.players`.
- Inventory via `bot.inventory`.
- Physics via prismarine-physics; movement via `bot.setControlState` or pathfinder.
- Load plugins with `bot.loadPlugin(plugin)`.

### Key Built-in Capabilities
- Digging / placing blocks
- Inventory, crafting, chests, furnaces
- Entity attack, vehicles, elytra
- Chat (use `messagestr` for custom formats)
- Health, food, weather, time

## Recommended Third-Party Plugins (use these first)

| Plugin | Purpose | Repo |
|--------|---------|------|
| mineflayer-pathfinder | A* pathfinding | Karang/mineflayer-pathfinder |
| prismarine-viewer | Live web view of bot | PrismarineJS/prismarine-viewer |
| mineflayer-collectblock | Collect blocks easily | PrismarineJS/mineflayer-collectblock |
| mineflayer-auto-eat | Auto eat when hungry | link-discord/mineflayer-auto-eat |
| mineflayer-pvp | PvP/PvE helpers | PrismarineJS/mineflayer-pvp |
| mineflayer-statemachine | Complex behaviors | PrismarineJS/mineflayer-statemachine |
| MineflayerArmorManager | Auto armor | G07cha/MineflayerArmorManager |

```js
const { pathfinder, Movements, goals } = require('mineflayer-pathfinder')
bot.loadPlugin(pathfinder)
```

Pathfinder distinction:
- **Movements** = how the bot is allowed to travel
- **Goal** = what condition it wants to satisfy

## Handling Issues — Preferred Workflow

**Do this order every time a problem appears:**

1. Capture the **exact** error, stack, versions (Mineflayer, Node, MC server, proxy), and the operation being attempted.
2. Classify the layer (server/proxy, protocol, core, plugin, application).
3. Check official FAQ → https://github.com/PrismarineJS/mineflayer/blob/master/docs/FAQ.md
4. Search GitHub issues of PrismarineJS/mineflayer (and the relevant plugin) for the exact error string.
5. Look in official `examples/` — digger, chest, pathfinder, reconnector, chat_parsing, guard, etc.
6. Search / ask Prismarine Discord: https://discord.gg/GsEFRM8
7. Only then write a minimal, evidence-backed fix.

### Common Failure Modes & Community Fixes

| Symptom | Likely Cause | First Action |
|---------|--------------|--------------|
| Protocol / data error on connect | Wrong version | Pin `version` to a tested one from lib/version.js |
| Microsoft auth fails | Missing `auth: 'microsoft'` or wrong email | Remove password field; use browser login flow |
| `Cannot read property of undefined` | Code ran before spawn | Move logic inside `bot.once('spawn')` |
| Bot kicked for invalid move / anti-cheat | Server strict + physics mismatch | Update mineflayer; soften pathfinder movements |
| placeBlock / dig hangs | Waiting for blockUpdate that never comes | Add timeout + abort; see collectblock / digger examples |
| Chat not firing on Spigot/custom | Custom chat format | Use `messagestr` + regex (chat_parsing.js) |
| Disconnect on lag / proxy transfer | Default timeout too low | Raise `checkTimeoutInterval`; use reconnector.js |
| CPU 100% on reconnect | Listeners not cleaned | `bot.removeAllListeners()` before recreating |
| Spawn protection blocks actions | Near world spawn | Move away or wait |

### Reconnect Pattern (do not reinvent)

See official `examples/reconnector.js`:

```js
function createAndConnect() {
  const bot = mineflayer.createBot({...})
  bot.on('end', () => {
    setTimeout(createAndConnect, 5000) // or exponential backoff
  })
}
```

## Advanced Debugging Doctrine

Never enter an uncontrolled trial-and-error loop.

**Evidence ladder:**
1. Capture exact failure (error, stack, full environment).
2. Classify the layer.
3. Search exact error in Mineflayer + relevant plugin repos.
4. Compare environment (versions, proxy, server software).
5. Inspect source if needed — follow the dependency chain.
6. Apply the smallest evidence-backed fix.
7. Verify with a minimal reproduction.

Distinguish clearly:
- **FACT** — what was observed
- **HYPOTHESIS** — possible cause
- **EVIDENCE** — what supports it
- **TEST** — how you will confirm
- **CONCLUSION** — only after the test

If changing a subsystem cannot affect the layer where the failure occurs, stop modifying that subsystem.

Prefer root-cause fixes. If multiple plugins fail after a version bump, investigate protocol/data compatibility first.

Bounded retries only. Classify whether a failure is even retryable (protocol incompatibility is not).

## State / Action / Goal

Separate:
- **State** — what is true now (health, position, inventory, open window, current path)
- **Action** — what the bot can do (dig, equip, attack, chat, open container)
- **Goal** — desired outcome (reach coord, obtain 32 logs, protect player)

Prefer: observe → select goal → act → verify → recover/continue.

For complex bots, use explicit state machines (or `mineflayer-statemachine`) instead of dozens of uncoordinated listeners.

## When Writing New Code

- Keep plugins modular (`inject(bot)`).
- Prefer async/await + timeouts for dig/place/path.
- Never assume the world is fully loaded.
- Multi-bot: independent instances (see multiple.js / multiple_from_file.js).
- Log useful categories: `[CONNECTION] [AUTH] [SPAWN] [PATH] [ACTION] [STATE] [ERROR] [RECOVERY]`.
- Do not hide errors during development (`hideErrors: true` is for production only).

## Official Documentation (always prefer these)

- API: https://github.com/PrismarineJS/mineflayer/blob/master/docs/api.md
- Tutorial: https://github.com/PrismarineJS/mineflayer/blob/master/docs/tutorial.md
- FAQ: https://github.com/PrismarineJS/mineflayer/blob/master/docs/FAQ.md
- Examples: https://github.com/PrismarineJS/mineflayer/tree/master/examples
- Supported versions: lib/version.js
- Discord: https://discord.gg/GsEFRM8

## Community-First Rule (enforce this)

If you are about to write a retry loop, a custom pathfinding heuristic, a complex inventory sorter, or a chat parser:

**STOP.** Search Discord + GitHub issues + examples folder first.  
Most “hard” problems already have a working solution or a known limitation with a recommended workaround.

The preferred hierarchy:

```
Existing project code
→ official docs & examples
→ relevant plugin docs
→ GitHub issues / discussions
→ community implementations
→ source inspection
→ minimal reproduction
→ new implementation
```

Goal is a bot whose behavior can be explained, reproduced, and recovered when Minecraft, Mineflayer, plugins, or servers change — not just something that works once by accident.

