import * as PIXI from "pixi.js-legacy";
import { PerkProperties } from "../../../shared/defs/gameObjects/perkDefs.ts";
import { MapObjectDefs } from "../../../shared/defs/register.ts";
import { collider } from "../../../shared/utils/collider.ts";
import { util } from "../../../shared/utils/util.ts";
import { v2 } from "../../../shared/utils/v2.ts";
import type { Camera } from "../camera.ts";
import type { Map as GameMap } from "../map.ts";
import type { Obstacle } from "./obstacle.ts";
import type { Player, PlayerBarn } from "./player.ts";
import type { SmokeBarn } from "./smoke.ts";

const OUTLINE_OFFSETS = [
    [2, 0],
    [-2, 0],
    [0, 2],
    [0, -2],
    [1.5, 1.5],
    [-1.5, 1.5],
    [1.5, -1.5],
    [-1.5, -1.5],
];
const OUTLINE_ALPHA = 0.5;
const RT_PAD = 8;
type OutlineColor = "#fff" | "#000";

function cloneBody(src: PIXI.DisplayObject): PIXI.Container | null {
    if (!(src instanceof PIXI.Container) || src instanceof PIXI.Text) return null;

    const clone = src instanceof PIXI.Sprite ? new PIXI.Sprite(src.texture) : new PIXI.Container();
    if (clone instanceof PIXI.Sprite && src instanceof PIXI.Sprite) clone.anchor.copyFrom(src.anchor);
    clone.position.copyFrom(src.position);
    clone.scale.copyFrom(src.scale);
    clone.pivot.copyFrom(src.pivot);
    clone.rotation = src.rotation;
    clone.visible = src.visible;
    for (const child of src.children) {
        const copy = cloneBody(child);
        if (copy) clone.addChild(copy);
    }
    return clone;
}

function ensureTexture(
    current: PIXI.RenderTexture | null,
    width: number,
    height: number,
    resolution: number,
) {
    if (
        current
        && current.width === width
        && current.height === height
        && current.baseTexture.resolution === resolution
    ) {
        return current;
    }
    current?.destroy(true);
    return PIXI.RenderTexture.create({ width, height, resolution });
}

function obstacleOverlaps(obstacle: Obstacle, col: ReturnType<typeof collider.createCircle>) {
    const def = MapObjectDefs.typeToDef(obstacle.type, "obstacle");
    if (def.aabb) {
        const bounds = collider.transform(def.aabb, obstacle.pos, obstacle.rot, obstacle.scale);
        if (collider.intersect(bounds, col)) return true;
    }
    return collider.intersect(obstacle.collider, col);
}

function drawOutline(
    source: HTMLCanvasElement,
    target: HTMLCanvasElement,
    resolution: number,
    color: OutlineColor,
) {
    if (target.width !== source.width || target.height !== source.height) {
        target.width = source.width;
        target.height = source.height;
    }

    const ctx = target.getContext("2d");
    if (!ctx) return;

    ctx.clearRect(0, 0, target.width, target.height);
    for (const [x, y] of OUTLINE_OFFSETS) {
        ctx.drawImage(source, x * resolution, y * resolution);
    }
    // Keep only the pixels outside the original silhouette, then color the edge.
    ctx.globalCompositeOperation = "destination-out";
    ctx.drawImage(source, 0, 0);
    ctx.globalCompositeOperation = "source-in";
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, target.width, target.height);
    ctx.globalCompositeOperation = "source-over";
}

class XraySilhouette {
    root = new PIXI.Sprite();
    maskScene = new PIXI.Container();
    maskRT: PIXI.RenderTexture | null = null;
    outlineCanvas = document.createElement("canvas");
    outlineTexture: PIXI.Texture | null = null;

    constructor() {
        this.root.alpha = OUTLINE_ALPHA;
        this.root.visible = false;
    }

    sync(player: Player, camera: Camera, renderer: PIXI.IRenderer, color: OutlineColor) {
        this.maskScene.removeChildren().forEach((child) => child.destroy({ children: true }));

        const body = cloneBody(player.bodyContainer);
        if (!body) {
            this.hide();
            return;
        }
        this.maskScene.addChild(body);

        const bounds = this.maskScene.getLocalBounds();
        if (bounds.width <= 0 || bounds.height <= 0) {
            this.hide();
            return;
        }

        const screen = camera.m_pointToScreen(player.m_visualPos);
        const screenScale = camera.m_pixels(1);
        const width = Math.max(2, Math.ceil(bounds.width * screenScale + RT_PAD * 2));
        const height = Math.max(2, Math.ceil(bounds.height * screenScale + RT_PAD * 2));
        const resolution = renderer.resolution || 1;

        this.maskRT = ensureTexture(this.maskRT, width, height, resolution);

        this.maskScene.scale.set(screenScale, screenScale);
        this.maskScene.position.set(
            -bounds.x * screenScale + RT_PAD,
            -bounds.y * screenScale + RT_PAD,
        );
        renderer.render(this.maskScene, { renderTexture: this.maskRT, clear: true });

        const maskCanvas = renderer.extract.canvas(this.maskRT) as HTMLCanvasElement;
        drawOutline(maskCanvas, this.outlineCanvas, resolution, color);

        if (
            !this.outlineTexture
            || this.outlineTexture.baseTexture.realWidth !== this.outlineCanvas.width
            || this.outlineTexture.baseTexture.realHeight !== this.outlineCanvas.height
            || this.outlineTexture.baseTexture.resolution !== resolution
        ) {
            this.outlineTexture?.destroy(true);
            this.outlineTexture = PIXI.Texture.from(this.outlineCanvas, { resolution });
        } else {
            this.outlineTexture.update();
        }

        this.root.texture = this.outlineTexture;
        this.root.position.set(
            screen.x + bounds.x * screenScale - RT_PAD,
            screen.y + bounds.y * screenScale - RT_PAD,
        );
        this.root.visible = true;
    }

    hide() {
        this.root.visible = false;
    }

    destroy() {
        this.maskRT?.destroy(true);
        this.outlineTexture?.destroy(true);
        this.root.destroy();
        this.maskScene.destroy({ children: true });
    }
}

export class XrayRenderer {
    container = new PIXI.Container();
    silhouettes = new Map<number, XraySilhouette>();

    free() {
        for (const silhouette of this.silhouettes.values()) {
            silhouette.destroy();
        }
        this.silhouettes.clear();
    }

    getOutlineColor(p: Player, activePlayer: Player, map: GameMap, smokeBarn: SmokeBarn): OutlineColor | null {
        // Smoke takes precedence when cover overlaps.
        for (const smoke of smokeBarn.m_particles) {
            if (!smoke.active || !smoke.sprite.visible || smoke.sprite.alpha <= 0) continue;
            if (!util.sameLayer(smoke.layer, p.layer) && !(p.layer & 2) && !(smoke.layer & 2)) {
                continue;
            }
            if (v2.distance(smoke.pos, p.m_pos) < smoke.rad + p.m_rad) {
                return "#000";
            }
        }

        if (!util.sameLayer(p.layer, activePlayer.layer) && !(activePlayer.layer & 2)) {
            return "#fff";
        }

        const col = collider.createCircle(p.m_pos, p.m_rad);

        for (const building of map.m_buildingPool.m_getPool()) {
            if (
                building.active
                && !building.ceilingDead
                && util.sameLayer(building.layer, p.layer)
                && building.ceiling.fadeAlpha > 0
                && building.isInsideCeiling(col)
            ) {
                return "#fff";
            }
        }

        for (const obstacle of map.m_obstaclePool.m_getPool()) {
            if (!obstacle.active || obstacle.dead || !util.sameLayer(obstacle.layer, p.layer)) continue;
            const sprite = obstacle.sprite;
            if (!sprite.visible || sprite.alpha <= 0) continue;
            // Transparent scenery is cover only if it actually draws over the player.
            if (
                sprite.__layerIdx < p.container.__layerIdx
                || (sprite.__layerIdx === p.container.__layerIdx && (
                    sprite.__zOrd < p.container.__zOrd
                    || (sprite.__zOrd === p.container.__zOrd && sprite.__zIdx <= p.container.__zIdx)
                ))
            ) continue;
            if (obstacleOverlaps(obstacle, col)) return "#fff";
        }

        return null;
    }

    update(
        activePlayer: Player,
        activeId: number,
        playerBarn: PlayerBarn,
        map: GameMap,
        smokeBarn: SmokeBarn,
        camera: Camera,
        renderer: PIXI.IRenderer,
    ) {
        for (const silhouette of this.silhouettes.values()) {
            silhouette.hide();
        }
        if (!activePlayer.m_hasPerk("xray_vision") || activePlayer.m_netData.m_dead) {
            return;
        }

        const { range } = PerkProperties.xray_vision;
        const myGroup = playerBarn.getPlayerInfo(activeId).groupId;

        for (const p of playerBarn.playerPool.m_getPool()) {
            if (!p.active || p.m_netData.m_dead || p.__id === activeId) continue;
            if (playerBarn.getPlayerInfo(p.__id).groupId === myGroup) continue;
            if (v2.distance(p.m_pos, activePlayer.m_pos) > range) continue;
            const color = this.getOutlineColor(p, activePlayer, map, smokeBarn);
            if (!color) continue;

            let silhouette = this.silhouettes.get(p.__id);
            if (!silhouette) {
                silhouette = new XraySilhouette();
                this.silhouettes.set(p.__id, silhouette);
                this.container.addChild(silhouette.root);
            }
            silhouette.sync(p, camera, renderer, color);
        }
    }
}
