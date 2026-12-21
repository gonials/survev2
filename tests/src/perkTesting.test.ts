import { expect, test } from "vitest";
import { NoOpSocket } from "../../server/src/game/socket.ts";
import { BaseDefs, GunDefs } from "../../shared/defs/gameObjects/gunDefs.ts";
import { GameConfig, TeamMode, WeaponSlot } from "../../shared/gameConfig.ts";
import { JoinMsg } from "../../shared/net/joinMsg.ts";
import { v2 } from "../../shared/utils/v2.ts";
import { createGame } from "./gameTestHelpers.ts";

function join(game: ReturnType<typeof createGame>, name: string, testPerks: string[] = []) {
    const msg = new JoinMsg();
    msg.name = name;
    msg.testPerks = testPerks;
    return game.clientBarn.addClientWithPlayer(new NoOpSocket(), {
        userId: null,
        findGameIp: "",
        groupData: { autoFill: false, playerCount: 1, groupHashToJoin: "" },
    }, msg)!.player!;
}

const throwables = ["frag", "mirv", "smoke", "strobe", "snowball", "potato", "tomato", "coconut"] as const;

test("Perk Testing gives every player the full gun rack, ammo, and 100 of each throwable", () => {
    const game = createGame(TeamMode.Squad, "perk_testing");

    for (const name of ["First", "Second"]) {
        const lootStart = game.lootBarn.loots.length;
        const player = join(game, name, ["xray_vision"]);
        const drops = game.lootBarn.loots.slice(lootStart);

        expect(player.hasPerk("xray_vision")).toBe(true);
        expect(drops.filter((loot) => GunDefs[loot.type]).map((loot) => loot.type).sort()).toEqual(
            Object.keys(BaseDefs).sort(),
        );
        for (const gun of Object.values(BaseDefs)) {
            if (gun.ammoSpawnCount === 0) continue;
            expect(drops.filter((loot) => loot.type === gun.ammo)).toHaveLength(1);
            expect(drops.find((loot) => loot.type === gun.ammo)!.count).toBeGreaterThanOrEqual(
                gun.ammoSpawnCount,
            );
        }
        for (const loot of drops) {
            expect(loot.layer).toBe(player.layer);
            expect(v2.distance(loot.pos, player.pos)).toBeLessThanOrEqual(18.001);
            expect(game.map.canPlayerSpawn(loot.pos)).toBe(true);
        }
        expect(new Set(drops.map(({ pos }) => `${pos.x},${pos.y}`)).size).toBe(drops.length);
        for (const item of throwables) {
            expect(player.invManager.get(item)).toBe(100);
            expect(player.invManager.getMaxCapacity(item)).toBe(100);
        }

        const bugle = drops.find((loot) => loot.type === "bugle")!;
        player.pickupLoot(bugle);
        expect(player.weapons[WeaponSlot.Primary]).toMatchObject({ type: "bugle", ammo: 1 });
        player.weaponManager.dropGun(WeaponSlot.Primary);
        expect(player.weapons[WeaponSlot.Primary].type).toBe("");
    }
});

test("Perk Testing generates dense foliage and additional buildings", () => {
    const game = createGame(TeamMode.Squad, "perk_testing");
    const obstacles = game.map.obstacles.map(({ type }) => type);
    const buildings = game.map.buildings.map(({ type }) => type);

    expect(obstacles.filter((type) => type === "tree_01").length).toBeGreaterThanOrEqual(42);
    expect(obstacles.filter((type) => type === "bush_01").length).toBeGreaterThanOrEqual(65);
    expect(buildings).toEqual(expect.arrayContaining([
        "house_red_01",
        "house_red_02",
        "barn_01",
        "warehouse_01",
        "shack_01",
        "hut_01",
        "outhouse_01",
    ]));
    expect(game.map.structures.some(({ type }) => type === "bunker_structure_01")).toBe(true);
});

test("Normal maps keep normal starting loot and throwable limits", () => {
    const game = createGame(TeamMode.Squad, "test_normal");
    const lootStart = game.lootBarn.loots.length;
    const player = join(game, "Normal", ["xray_vision"]);
    expect(player.hasPerk("xray_vision")).toBe(false);
    expect(game.lootBarn.loots).toHaveLength(lootStart);
    for (const item of throwables) {
        expect(player.invManager.get(item)).toBe(0);
        expect(player.invManager.getMaxCapacity(item)).toBe(GameConfig.bagSizes[item][0]);
    }
    expect(player.weaponManager.canRemoveGun(BaseDefs.bugle)).toBe(false);
});
