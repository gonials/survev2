import { GameConfig, type InventoryItem } from "../../gameConfig.ts";
import { util } from "../../utils/util.ts";
import { v2 } from "../../utils/v2.ts";
import { ThrowableDefs } from "../gameObjects/throwableDefs.ts";
import type { MapDef } from "../mapDefs.ts";
import { Main, type PartialMapDef } from "./baseDefs.ts";

export const perkTestingThrowables = (Object.keys(GameConfig.bagSizes) as InventoryItem[])
    .filter((item) => ThrowableDefs[item]?.handImg?.equip);
export const perkTestingThrowableCount = 100;

function location(type: string, x: number, y: number, rad = 5) {
    return { type, pos: v2.create(x, y), rad, retryOnFailure: true };
}

export const PerkTesting = util.mergeDeep(
    {},
    Main,
    {
        desc: {
            name: "Perk Testing",
        },
        gameMode: {
            maxPlayers: 16,
            killLeaderEnabled: false,
        },
        gameConfig: {
            bagSizes: Object.fromEntries(perkTestingThrowables.map((item) => [
                item,
                GameConfig.bagSizes[item].map(() => perkTestingThrowableCount),
            ])),
        },
        mapGen: {
            map: {
                baseWidth: 160,
                baseHeight: 160,
                scale: { small: 1, large: 1 },
                extension: 32,
                shoreInset: 16,
                grassInset: 8,
                rivers: {
                    lakes: [],
                    weights: [{ weight: 1, widths: [] }],
                    spawnCabins: false,
                },
            },
            places: [{ name: "Testing Grounds", pos: v2.create(0.5, 0.5) }],
            customSpawnRules: {
                locationSpawns: [
                    location("house_red_01", 0.23, 0.36),
                    location("warehouse_01", 0.72, 0.26),
                    location("barn_01", 0.27, 0.72),
                    location("bunker_structure_01", 0.67, 0.73),
                    location("house_red_02", 0.44, 0.18),
                    location("shack_01", 0.19, 0.54, 12),
                    location("hut_01", 0.81, 0.51, 8),
                    location("outhouse_01", 0.51, 0.83, 8),
                ],
                placeSpawns: [],
            },
            densitySpawns: [{ stone_01: 6, crate_01: 4, barrel_01: 3, loot_tier_1: 10 }],
            fixedSpawns: [{ tree_01: 42, bush_01: 65 }],
            randomSpawns: [],
            spawnReplacements: [{}],
            importantSpawns: [],
        },
    } satisfies PartialMapDef,
) as MapDef;
