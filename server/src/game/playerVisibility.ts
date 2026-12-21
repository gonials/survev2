import { PerkProperties } from "../../../shared/defs/gameObjects/perkDefs.ts";
import { MapObjectDefs } from "../../../shared/defs/register.ts";
import { GameConfig } from "../../../shared/gameConfig.ts";
import { ObjectType } from "../../../shared/net/objectSerializeFns.ts";
import { collider } from "../../../shared/utils/collider.ts";
import { collisionHelpers } from "../../../shared/utils/collisionHelpers.ts";
import { util } from "../../../shared/utils/util.ts";
import { v2 } from "../../../shared/utils/v2.ts";
import type { Game } from "./game.ts";
import type { Building } from "./objects/building.ts";
import type { GameObject } from "./objects/gameObject.ts";
import type { Player } from "./objects/player.ts";

export function filterPlayerVisibility(game: Game, viewer: Player, objects: Set<GameObject>) {
    const xray = !viewer.dead && viewer.hasPerk("xray_vision");
    const xrayTargets: Array<{ id: number; smoke: boolean }> = [];
    const openRoofs = new Map<Building, boolean>();
    const viewerBounds = collider.createCircle(viewer.pos, GameConfig.player.maxVisualRadius);
    const noCeilingReveal = viewer.layer !== 0
        && game.grid.intersectCollider(viewerBounds).some((obj) =>
            obj.__type === ObjectType.Structure
            && obj.stairs.some((stair) => stair.noCeilingReveal && collider.intersect(stair.collision, viewerBounds))
        );

    function canSeeInside(building: Building) {
        const cached = openRoofs.get(building);
        if (cached !== undefined) return cached;

        const def = MapObjectDefs.typeToDef(building.type, "building");
        const distance = def.ceiling.vision?.dist ?? 5.5;
        const width = def.ceiling.vision?.width ?? 2.75;
        let canSee = false;
        if (!noCeilingReveal && (building.layer === viewer.layer || (viewer.layer & 2))) {
            const obstacles = game.grid.intersectCollider(collider.createCircle(viewer.pos, distance + width))
                .filter((obj) => obj.__type === ObjectType.Obstacle);
            canSee = building.zoomRegions.some(({ zoomIn }) =>
                zoomIn
                && collisionHelpers.scanCollider(
                    zoomIn,
                    obstacles,
                    viewer.pos,
                    viewer.layer,
                    0.5,
                    width * 2,
                    distance,
                    5,
                )
            );
        }
        openRoofs.set(building, canSee);
        return canSee;
    }

    function cover(target: Player): "smoke" | "cover" | undefined {
        // Canopies can extend outside an obstacle's collision bounds in the grid.
        const nearby = game.grid.intersectCollider(collider.createCircle(target.pos, target.rad + game.grid.cellSize));
        if (
            nearby.some((obj) =>
                obj.__type === ObjectType.Smoke && !obj.destroyed && obj.rad > 0
                && (util.sameLayer(obj.layer, target.layer) || (obj.layer & 2) || (target.layer & 2))
                && v2.distance(obj.pos, target.pos) < obj.rad + target.rad
            )
        ) return "smoke";

        if (!util.sameLayer(viewer.layer, target.layer)) return "cover";

        for (const obj of nearby) {
            if (obj.destroyed || !util.sameLayer(obj.layer, target.layer)) continue;
            if (obj.__type === ObjectType.Building && !obj.ceilingDead) {
                if (
                    obj.zoomRegions.some(({ zoomIn }) => zoomIn && collider.intersect(zoomIn, target.collider))
                    && MapObjectDefs.typeToDef(obj.type, "building").ceiling.imgs.some((img) =>
                        img.sprite !== "none" && img.alpha > 0
                    )
                    && !canSeeInside(obj)
                ) return "cover";
            } else if (obj.__type === ObjectType.Obstacle && !obj.dead) {
                const def = MapObjectDefs.typeToDef(obj.type, "obstacle");
                // Only scenery drawn above the base player draw order can conceal a player.
                if (def.img.sprite === "none" || (def.img.alpha ?? 1) <= 0 || (def.img.zIdx ?? 0) <= 18) continue;
                const bounds = def.aabb ? collider.transform(def.aabb, obj.pos, obj.rot, obj.scale) : obj.collider;
                if (collider.intersect(bounds, target.collider)) return "cover";
            }
        }
    }

    for (const obj of objects) {
        if (obj.__type !== ObjectType.Player || obj.teamId === viewer.teamId) continue;
        const concealed = cover(obj);
        if (!concealed) continue;
        if (xray && !obj.dead && v2.distance(viewer.pos, obj.pos) <= PerkProperties.xray_vision.range) {
            xrayTargets.push({ id: obj.__id, smoke: concealed === "smoke" });
        } else {
            objects.delete(obj);
        }
    }

    // A moving disguise also carries the player's position.
    for (const obj of objects) {
        if (obj.__type !== ObjectType.Obstacle || obj.dead || obj.skinPlayerId === undefined) continue;
        const owner = game.objectRegister.getById(obj.skinPlayerId);
        if (!owner || !objects.has(owner)) objects.delete(obj);
    }
    return xrayTargets;
}
