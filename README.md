<div align="center">
    <img src="./client/public/img/survev_logo_full.png" alt="Survev logo" style="height: 200px;">
</div>
<hr />
<div align="center">
    <img src="https://img.shields.io/badge/node.js%20-%235FA04E.svg?style=for-the-badge&logo=nodedotjs&logoColor=white">
    <img src="https://img.shields.io/badge/typescript-%233178C6?style=for-the-badge&logo=typescript&logoColor=white">
    <img src="https://img.shields.io/badge/hono-%23E36002.svg?style=for-the-badge&logo=hono&logoColor=white">
    <img src="https://img.shields.io/badge/jquery-%230769AD.svg?style=for-the-badge&logo=jquery&logoColor=white">
    <img src="https://img.shields.io/badge/drizzle-%23C5F74F?style=for-the-badge&logo=drizzle&logoColor=black">
    <img src="https://img.shields.io/badge/vite-%23646CFF.svg?style=for-the-badge&logo=vite&logoColor=white">
</div>
<br />
<div align="center">
    Open-source recreation of 2D top-down battle royale surviv.io.
</div>
<br />

## Development
Start the client dev server using `pnpm dev:client` and API / game servers with `pnpm dev:server`,  
or traverse into client and server directories individually to run `pnpm dev` in each.

[Jump to the X-Ray Vision porting guide and full highlighted diff](#x-ray-vision) below.

### Database and accounts
Accounts are optional, they require a PostgreSQL database, to disable them add `database: { enabled: false }` to `survev-config.hjson`.

After installing [PostgreSQL](https://www.postgresql.org), start the service and create a database:
```sh
sudo -u postgres initdb --locale=C.UTF-8 --encoding=UTF8 -D /var/lib/postgres/data --data-checksums

systemctl enable --now postgresql.service

sudo -u postgres createuser survev
sudo -u postgres createdb survev -O survev
```

Then populate the database with the schema:
```sh
cd server

# Run this everytime you make changes to schema.ts.
pnpm run db:generate
pnpm run db:migrate

# Start the server
pnpm run dev
# or
# pnpm run dev:api
# pnpm run dev:game
```

To interact with the database through an interface:
```sh
pnpm run db:studio 
```

To wipe the database and start over:
```sh
# Set database permissions.
sudo -u postgres psql -c "ALTER USER survev WITH PASSWORD 'survev';"

# Wipe database.
pnpm run db:wipe
```

**NOTE:** Do not run this in production!

### Caching
Caching is disabled by default. Set `cachingEnabled` to `true` in `config.ts` to use it.

Install [Redis](https://redis.io):
```sh
sudo apt install redis-server
```

Ensure Redis starts on boot and is running:
```sh
systemctl enable --now redis-server
```

## Production
See [HOSTING.md](./HOSTING.md)

## Porting perks to another Survev version

### X-Ray Vision

This port includes X-Ray Vision only. It does not replace Squad mode or add the Perk Testing menu, test map, gun racks, or grenade loadout.

The server filters enemy updates **before** it builds each viewer's snapshot. A concealed enemy is included only for a viewer with X-Ray Vision within 48 world units, subject to normal network culling. Allies and normally visible enemies are unaffected. The client draws fully opaque outlines only for the targets listed by the server: black for smoke, white for roofs, foliage, or another floor. Smoke takes precedence when cover overlaps. Public gameplay cues such as gunfire and intentional minimap reveals are separate from live enemy snapshots.

#### How to port it

1. Apply the highlighted patch below. It targets `c6185e31`, the last revision here before the original perk work. On a different version, merge the hunks by their surrounding code and adapt the grid, building geometry, and Pixi APIs if they changed.
2. Pick the next available `protocolVersion` in the destination branch if it already uses `1030` or later. The update message must write and read `xrayTargets` in the same position, before `ack`. Keep the perk definition order identical on the server and client. Rebuild the client (including the loadout atlas) and restart the API and game servers together.
3. Give players a way to acquire the perk. The patch registers it but does not add it to a loot pool. For normal pickups, add `{ name: "xray_vision", count: 1, weight: 1 }` to the desired map's perk loot tier (for example `tier_perks` in [baseDefs.ts](shared/defs/maps/baseDefs.ts)). For a deterministic local test, use `player.addPerk("xray_vision", false)` in server-side test setup. Do not copy the sandbox's client-submitted perk selector into regular matchmaking.
4. Copy the [packet-level regression tests](tests/src/playerVisibility.test.ts) if the destination has the same test harness. That file is entirely new for this feature. Run `pnpm test run src/playerVisibility.test.ts src/net.test.ts` from `tests/`, and `pnpm typecheck` from both `client/` and `server/`.

#### All runtime changes

`+` marks additions and `-` marks replacements. The SVG, renderer, and server visibility module are complete new files.

From the destination checkout, use the path to **this version** of `README.md` to check the patch before applying it:

```sh
xray_guide=/path/to/source/README.md
awk '/^```diff$/{p=1; next} /^```$/{p=0} p' "$xray_guide" | git apply --check
awk '/^```diff$/{p=1; next} /^```$/{p=0} p' "$xray_guide" | git apply
```

<details>
<summary>Show the full X-Ray-only diff</summary>

```diff
diff --git a/client/atlas-builder/defs/loadout.ts b/client/atlas-builder/defs/loadout.ts
--- a/client/atlas-builder/defs/loadout.ts
+++ b/client/atlas-builder/defs/loadout.ts
@@ -463,2 +463,3 @@ export const LoadoutAtlas: AtlasDef = {
         "loot/loot-perk-windwalk.svg",
+        "loot/loot-perk-xray-vision.svg",
         "loot/loot-scope-00.svg",
diff --git a/client/public/img/loot/loot-perk-xray-vision.svg b/client/public/img/loot/loot-perk-xray-vision.svg
new file mode 100644
--- /dev/null
+++ b/client/public/img/loot/loot-perk-xray-vision.svg
@@ -0,0 +1,5 @@
+<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">
+  <path fill="#fff" d="M64 28c-22.4 0-41.3 13.7-49.2 33.2a6 6 0 0 0 0 5.6C22.7 86.3 41.6 100 64 100s41.3-13.7 49.2-33.2a6 6 0 0 0 0-5.6C105.3 41.7 86.4 28 64 28zm0 60c-16.4 0-30.7-9.4-37.8-24C33.3 49.4 47.6 40 64 40s30.7 9.4 37.8 24C94.7 78.6 80.4 88 64 88z"/>
+  <circle cx="64" cy="64" r="14" fill="#fff"/>
+  <circle cx="64" cy="64" r="6" fill="#1a1a1a"/>
+</svg>
diff --git a/client/src/en.json b/client/src/en.json
--- a/client/src/en.json
+++ b/client/src/en.json
@@ -827,2 +827,4 @@
   "game-final_bugle-desc": "When you die, nearby allies are bloodlusted for a short period of time.",
+  "game-xray_vision": "X-Ray Vision",
+  "game-xray_vision-desc": "See outlines of enemies hidden under roofs, underground, in smoke, or in bushes.",
   "game-high_velocity": "High-Velocity Rounds",
diff --git a/client/src/game.ts b/client/src/game.ts
--- a/client/src/game.ts
+++ b/client/src/game.ts
@@ -45,2 +45,3 @@ import { ShotBarn } from "./objects/shot.ts";
 import { SmokeBarn } from "./objects/smoke.ts";
+import { XrayRenderer } from "./objects/xray.ts";
 import { Renderer } from "./renderer.ts";
@@ -86,2 +87,3 @@ export class Game {
     m_smokeBarn!: SmokeBarn;
+    m_xray!: XrayRenderer;
     m_deadBodyBarn!: DeadBodyBarn;
@@ -226,2 +228,3 @@ export class Game {
         this.m_smokeBarn = new SmokeBarn();
+        this.m_xray = new XrayRenderer();
         this.m_deadBodyBarn = new DeadBodyBarn();
@@ -287,2 +290,3 @@ export class Game {
             this.m_renderer.layers[3],
+            this.m_xray.container,
             this.m_debugDisplay,
@@ -359,2 +363,3 @@ export class Game {
             this.m_renderer.m_free();
+            this.m_xray.free();
             this.m_input.m_free();
@@ -988,2 +993,3 @@ export class Game {
         this.m_playerBarn.m_render(this.m_camera, debug);
+        this.m_xray.update(this.m_playerBarn, this.m_camera, this.m_pixi.renderer);
         this.m_bulletBarn.m_render(this.m_camera);
@@ -1146,2 +1152,3 @@ export class Game {
         }
+        this.m_xray.targets = msg.xrayTargets;
         this.m_spectating = this.m_activeId != this.m_localId;
diff --git a/client/src/objects/xray.ts b/client/src/objects/xray.ts
new file mode 100644
--- /dev/null
+++ b/client/src/objects/xray.ts
@@ -0,0 +1,188 @@
+import * as PIXI from "pixi.js-legacy";
+import type { UpdateMsg } from "../../../shared/net/updateMsg.ts";
+import type { Camera } from "../camera.ts";
+import type { Player, PlayerBarn } from "./player.ts";
+
+const OUTLINE_OFFSETS = [
+    [2, 0],
+    [-2, 0],
+    [0, 2],
+    [0, -2],
+    [1.5, 1.5],
+    [-1.5, 1.5],
+    [1.5, -1.5],
+    [-1.5, -1.5],
+];
+const OUTLINE_ALPHA = 1;
+const RT_PAD = 8;
+type OutlineColor = "#fff" | "#000";
+
+function cloneBody(src: PIXI.DisplayObject): PIXI.Container | null {
+    if (!(src instanceof PIXI.Container) || src instanceof PIXI.Text) return null;
+
+    const clone = src instanceof PIXI.Sprite ? new PIXI.Sprite(src.texture) : new PIXI.Container();
+    if (clone instanceof PIXI.Sprite && src instanceof PIXI.Sprite) clone.anchor.copyFrom(src.anchor);
+    clone.position.copyFrom(src.position);
+    clone.scale.copyFrom(src.scale);
+    clone.pivot.copyFrom(src.pivot);
+    clone.rotation = src.rotation;
+    clone.visible = src.visible;
+    for (const child of src.children) {
+        const copy = cloneBody(child);
+        if (copy) clone.addChild(copy);
+    }
+    return clone;
+}
+
+function ensureTexture(
+    current: PIXI.RenderTexture | null,
+    width: number,
+    height: number,
+    resolution: number,
+) {
+    if (
+        current
+        && current.width === width
+        && current.height === height
+        && current.baseTexture.resolution === resolution
+    ) {
+        return current;
+    }
+    current?.destroy(true);
+    return PIXI.RenderTexture.create({ width, height, resolution });
+}
+
+function drawOutline(
+    source: HTMLCanvasElement,
+    target: HTMLCanvasElement,
+    resolution: number,
+    color: OutlineColor,
+) {
+    if (target.width !== source.width || target.height !== source.height) {
+        target.width = source.width;
+        target.height = source.height;
+    }
+
+    const ctx = target.getContext("2d");
+    if (!ctx) return;
+
+    ctx.clearRect(0, 0, target.width, target.height);
+    for (const [x, y] of OUTLINE_OFFSETS) {
+        ctx.drawImage(source, x * resolution, y * resolution);
+    }
+    // Keep only the pixels outside the original silhouette, then color the edge.
+    ctx.globalCompositeOperation = "destination-out";
+    ctx.drawImage(source, 0, 0);
+    ctx.globalCompositeOperation = "source-in";
+    ctx.fillStyle = color;
+    ctx.fillRect(0, 0, target.width, target.height);
+    ctx.globalCompositeOperation = "source-over";
+}
+
+class XraySilhouette {
+    root = new PIXI.Sprite();
+    maskScene = new PIXI.Container();
+    maskRT: PIXI.RenderTexture | null = null;
+    outlineCanvas = document.createElement("canvas");
+    outlineTexture: PIXI.Texture | null = null;
+
+    constructor() {
+        this.root.alpha = OUTLINE_ALPHA;
+        this.root.visible = false;
+    }
+
+    sync(player: Player, camera: Camera, renderer: PIXI.IRenderer, color: OutlineColor) {
+        this.maskScene.removeChildren().forEach((child) => child.destroy({ children: true }));
+
+        const body = cloneBody(player.bodyContainer);
+        if (!body) {
+            this.hide();
+            return;
+        }
+        this.maskScene.addChild(body);
+
+        const bounds = this.maskScene.getLocalBounds();
+        if (bounds.width <= 0 || bounds.height <= 0) {
+            this.hide();
+            return;
+        }
+
+        const screen = camera.m_pointToScreen(player.m_visualPos);
+        const screenScale = camera.m_pixels(1);
+        const width = Math.max(2, Math.ceil(bounds.width * screenScale + RT_PAD * 2));
+        const height = Math.max(2, Math.ceil(bounds.height * screenScale + RT_PAD * 2));
+        const resolution = renderer.resolution || 1;
+
+        this.maskRT = ensureTexture(this.maskRT, width, height, resolution);
+
+        this.maskScene.scale.set(screenScale, screenScale);
+        this.maskScene.position.set(
+            -bounds.x * screenScale + RT_PAD,
+            -bounds.y * screenScale + RT_PAD,
+        );
+        renderer.render(this.maskScene, { renderTexture: this.maskRT, clear: true });
+
+        const maskCanvas = renderer.extract.canvas(this.maskRT) as HTMLCanvasElement;
+        drawOutline(maskCanvas, this.outlineCanvas, resolution, color);
+
+        if (
+            !this.outlineTexture
+            || this.outlineTexture.baseTexture.realWidth !== this.outlineCanvas.width
+            || this.outlineTexture.baseTexture.realHeight !== this.outlineCanvas.height
+            || this.outlineTexture.baseTexture.resolution !== resolution
+        ) {
+            this.outlineTexture?.destroy(true);
+            this.outlineTexture = PIXI.Texture.from(this.outlineCanvas, { resolution });
+        } else {
+            this.outlineTexture.update();
+        }
+
+        this.root.texture = this.outlineTexture;
+        this.root.position.set(
+            screen.x + bounds.x * screenScale - RT_PAD,
+            screen.y + bounds.y * screenScale - RT_PAD,
+        );
+        this.root.visible = true;
+    }
+
+    hide() {
+        this.root.visible = false;
+    }
+
+    destroy() {
+        this.maskRT?.destroy(true);
+        this.outlineTexture?.destroy(true);
+        this.root.destroy();
+        this.maskScene.destroy({ children: true });
+    }
+}
+
+export class XrayRenderer {
+    container = new PIXI.Container();
+    silhouettes = new Map<number, XraySilhouette>();
+    targets: UpdateMsg["xrayTargets"] = [];
+
+    free() {
+        for (const silhouette of this.silhouettes.values()) {
+            silhouette.destroy();
+        }
+        this.silhouettes.clear();
+    }
+
+    update(playerBarn: PlayerBarn, camera: Camera, renderer: PIXI.IRenderer) {
+        for (const silhouette of this.silhouettes.values()) {
+            silhouette.hide();
+        }
+        for (const { id, smoke } of this.targets) {
+            const player = playerBarn.getPlayerById(id);
+            if (!player?.active || player.m_netData.m_dead) continue;
+            let silhouette = this.silhouettes.get(id);
+            if (!silhouette) {
+                silhouette = new XraySilhouette();
+                this.silhouettes.set(id, silhouette);
+                this.container.addChild(silhouette.root);
+            }
+            silhouette.sync(player, camera, renderer, smoke ? "#000" : "#fff");
+        }
+    }
+}
diff --git a/server/src/game/client.ts b/server/src/game/client.ts
--- a/server/src/game/client.ts
+++ b/server/src/game/client.ts
@@ -19,2 +19,3 @@ import type { MapIndicator } from "./objects/mapIndicator.ts";
 import type { Player } from "./objects/player.ts";
+import { filterPlayerVisibility } from "./playerVisibility.ts";
 import type { ClientSocket } from "./socket.ts";
@@ -500,2 +501,3 @@ export class Client {
         newVisibleObjects.add(player);
+        updateMsg.xrayTargets = filterPlayerVisibility(game, player, newVisibleObjects);

diff --git a/server/src/game/objects/player.ts b/server/src/game/objects/player.ts
--- a/server/src/game/objects/player.ts
+++ b/server/src/game/objects/player.ts
@@ -3656,3 +3656,4 @@ export class Player extends BaseGameObject {
                 hasData: visible || p.playerStatusDirty,
-                pos: p.pos,
+                // A death or role change can send status without revealing the player on the map.
+                pos: visible ? p.pos : v2.create(0, 0),
                 visible,
diff --git a/server/src/game/playerVisibility.ts b/server/src/game/playerVisibility.ts
new file mode 100644
--- /dev/null
+++ b/server/src/game/playerVisibility.ts
@@ -0,0 +1,105 @@
+import { PerkProperties } from "../../../shared/defs/gameObjects/perkDefs.ts";
+import { MapObjectDefs } from "../../../shared/defs/register.ts";
+import { GameConfig } from "../../../shared/gameConfig.ts";
+import { ObjectType } from "../../../shared/net/objectSerializeFns.ts";
+import { collider } from "../../../shared/utils/collider.ts";
+import { collisionHelpers } from "../../../shared/utils/collisionHelpers.ts";
+import { util } from "../../../shared/utils/util.ts";
+import { v2 } from "../../../shared/utils/v2.ts";
+import type { Game } from "./game.ts";
+import type { Building } from "./objects/building.ts";
+import type { GameObject } from "./objects/gameObject.ts";
+import type { Player } from "./objects/player.ts";
+
+export function filterPlayerVisibility(game: Game, viewer: Player, objects: Set<GameObject>) {
+    const xray = !viewer.dead && viewer.hasPerk("xray_vision");
+    const xrayTargets: Array<{ id: number; smoke: boolean }> = [];
+    const openRoofs = new Map<Building, boolean>();
+    const viewerBounds = collider.createCircle(viewer.pos, GameConfig.player.maxVisualRadius);
+    const noCeilingReveal = viewer.layer !== 0
+        && game.grid.intersectCollider(viewerBounds).some((obj) =>
+            obj.__type === ObjectType.Structure
+            && obj.stairs.some((stair) => stair.noCeilingReveal && collider.intersect(stair.collision, viewerBounds))
+        );
+
+    function canSeeInside(building: Building) {
+        const cached = openRoofs.get(building);
+        if (cached !== undefined) return cached;
+
+        const def = MapObjectDefs.typeToDef(building.type, "building");
+        const distance = def.ceiling.vision?.dist ?? 5.5;
+        const width = def.ceiling.vision?.width ?? 2.75;
+        let canSee = false;
+        if (!noCeilingReveal && (building.layer === viewer.layer || (viewer.layer & 2))) {
+            const obstacles = game.grid.intersectCollider(collider.createCircle(viewer.pos, distance + width))
+                .filter((obj) => obj.__type === ObjectType.Obstacle);
+            canSee = building.zoomRegions.some(({ zoomIn }) =>
+                zoomIn
+                && collisionHelpers.scanCollider(
+                    zoomIn,
+                    obstacles,
+                    viewer.pos,
+                    viewer.layer,
+                    0.5,
+                    width * 2,
+                    distance,
+                    5,
+                )
+            );
+        }
+        openRoofs.set(building, canSee);
+        return canSee;
+    }
+
+    function cover(target: Player): "smoke" | "cover" | undefined {
+        // Canopies can extend outside an obstacle's collision bounds in the grid.
+        const nearby = game.grid.intersectCollider(collider.createCircle(target.pos, target.rad + game.grid.cellSize));
+        if (
+            nearby.some((obj) =>
+                obj.__type === ObjectType.Smoke && !obj.destroyed && obj.rad > 0
+                && (util.sameLayer(obj.layer, target.layer) || (obj.layer & 2) || (target.layer & 2))
+                && v2.distance(obj.pos, target.pos) < obj.rad + target.rad
+            )
+        ) return "smoke";
+
+        if (!util.sameLayer(viewer.layer, target.layer)) return "cover";
+
+        for (const obj of nearby) {
+            if (obj.destroyed || !util.sameLayer(obj.layer, target.layer)) continue;
+            if (obj.__type === ObjectType.Building && !obj.ceilingDead) {
+                if (
+                    obj.zoomRegions.some(({ zoomIn }) => zoomIn && collider.intersect(zoomIn, target.collider))
+                    && MapObjectDefs.typeToDef(obj.type, "building").ceiling.imgs.some((img) =>
+                        img.sprite !== "none" && img.alpha > 0
+                    )
+                    && !canSeeInside(obj)
+                ) return "cover";
+            } else if (obj.__type === ObjectType.Obstacle && !obj.dead) {
+                const def = MapObjectDefs.typeToDef(obj.type, "obstacle");
+                // Only scenery drawn above the base player draw order can conceal a player.
+                if (def.img.sprite === "none" || (def.img.alpha ?? 1) <= 0 || (def.img.zIdx ?? 0) <= 18) continue;
+                const bounds = def.aabb ? collider.transform(def.aabb, obj.pos, obj.rot, obj.scale) : obj.collider;
+                if (collider.intersect(bounds, target.collider)) return "cover";
+            }
+        }
+    }
+
+    for (const obj of objects) {
+        if (obj.__type !== ObjectType.Player || obj.teamId === viewer.teamId) continue;
+        const concealed = cover(obj);
+        if (!concealed) continue;
+        if (xray && !obj.dead && v2.distance(viewer.pos, obj.pos) <= PerkProperties.xray_vision.range) {
+            xrayTargets.push({ id: obj.__id, smoke: concealed === "smoke" });
+        } else {
+            objects.delete(obj);
+        }
+    }
+
+    // A moving disguise also carries the player's position.
+    for (const obj of objects) {
+        if (obj.__type !== ObjectType.Obstacle || obj.dead || obj.skinPlayerId === undefined) continue;
+        const owner = game.objectRegister.getById(obj.skinPlayerId);
+        if (!owner || !objects.has(owner)) objects.delete(obj);
+    }
+    return xrayTargets;
+}
diff --git a/shared/defs/gameObjects/perkDefs.ts b/shared/defs/gameObjects/perkDefs.ts
--- a/shared/defs/gameObjects/perkDefs.ts
+++ b/shared/defs/gameObjects/perkDefs.ts
@@ -144,2 +144,6 @@ export const PerkProperties = {
     },
+    xray_vision: {
+        range: 48,
+        color: 0xe8f4ff,
+    },
     trick_chatty: {
@@ -688,2 +692,14 @@ export const PerkDefs: Record<string, PerkDef> = {
     },
+    xray_vision: {
+        name: "X-Ray Vision",
+        type: "perk",
+        lootImg: {
+            sprite: "loot-perk-xray-vision.img",
+            tint: 0xffffff,
+            border: "loot-circle-outer-03.img",
+            borderTint: 0xffffff,
+            scale: 0.275,
+        },
+        sound: { pickup: "perk_pickup_01" },
+    },

diff --git a/shared/gameConfig.ts b/shared/gameConfig.ts
--- a/shared/gameConfig.ts
+++ b/shared/gameConfig.ts
@@ -157,3 +157,3 @@ export const GameConfig = {
     // or a definition item added, removed or moved
-    protocolVersion: 1028,
+    protocolVersion: 1030,
     Action,
diff --git a/shared/net/updateMsg.ts b/shared/net/updateMsg.ts
--- a/shared/net/updateMsg.ts
+++ b/shared/net/updateMsg.ts
@@ -279,2 +279,3 @@ export class UpdateMsg implements AbstractMsg {
     deletedPlayerIds: number[] = [];
+    xrayTargets: Array<{ id: number; smoke: boolean }> = [];

@@ -491,2 +492,7 @@ export class UpdateMsg implements AbstractMsg {

+        s.writeArray(this.xrayTargets, 8, ({ id, smoke }) => {
+            s.writeUint16(id);
+            s.writeBoolean(smoke);
+        });
+        s.writeAlignToNextByte();
         s.writeUint8(this.ack);
@@ -721,2 +727,4 @@ export class UpdateMsg implements AbstractMsg {
         }
+        this.xrayTargets = s.readArray(8, () => ({ id: s.readUint16(), smoke: s.readBoolean() }));
+        s.readAlignToNextByte();
         this.ack = s.readUint8();
```

</details>
