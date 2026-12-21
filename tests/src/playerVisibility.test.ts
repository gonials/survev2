import { expect, test, vi } from "vitest";
import type { Player } from "../../server/src/game/objects/player.ts";
import { TeamMode } from "../../shared/gameConfig.ts";
import { AliveCountsMsg, JoinedMsg, MapMsg, MsgStream, MsgType, UpdateMsg } from "../../shared/net/net.ts";
import { ObjectType } from "../../shared/net/objectSerializeFns.ts";
import { v2 } from "../../shared/utils/v2.ts";
import { createGame } from "./gameTestHelpers.ts";

function readUpdate(viewer: Player) {
    const send = vi.spyOn(viewer.client.socket, "send");
    viewer.game.objectRegister.serializeObjs();
    viewer.client.sendMsgs();
    const stream = new MsgStream(send.mock.lastCall![0]);
    send.mockRestore();
    for (let type = stream.deserializeMsgType(); type !== MsgType.None; type = stream.deserializeMsgType()) {
        switch (type) {
            case MsgType.Joined:
                new JoinedMsg().deserialize(stream.stream);
                break;
            case MsgType.Map:
                new MapMsg().deserialize(stream.stream);
                break;
            case MsgType.AliveCounts:
                new AliveCountsMsg().deserialize(stream.stream);
                break;
            case MsgType.Update: {
                const update = new UpdateMsg();
                update.deserialize(stream.stream, { m_getTypeById: () => ObjectType.Invalid });
                return update;
            }
            default:
                throw new Error(`Unexpected message ${type} before update`);
        }
        stream.stream.readAlignToNextByte();
    }
    throw new Error("No update was sent");
}

function ids(update: UpdateMsg) {
    return [...update.fullObjects, ...update.partObjects].map((obj) => obj.__id);
}

test("smoke removes enemy updates and disguises for ordinary viewers but not X-Ray viewers", () => {
    const game = createGame(TeamMode.Squad, "test_normal");
    const viewer = game.playerBarn.addTestPlayer({ pos: v2.create(50, 50) });
    const xray = game.playerBarn.addTestPlayer({ pos: v2.create(50, 52), group: viewer.group });
    const target = game.playerBarn.addTestPlayer({ pos: v2.create(62, 50) });
    const teammate = game.playerBarn.addTestPlayer({ pos: v2.create(62, 51), group: viewer.group });
    const disguise = game.map.genOutfitObstacle("barrel_01", target);
    xray.addPerk("xray_vision", false);

    expect(ids(readUpdate(viewer))).toContain(target.__id);
    expect(readUpdate(xray).xrayTargets).toEqual([]);
    game.objectRegister.flush();

    game.smokeBarn.addEmitter(target.pos, target.layer);
    game.smokeBarn.update(0.1);
    target.pos.x += 1;
    target.setPartDirty();
    const hidden = readUpdate(viewer);
    expect(hidden.delObjIds).toEqual(expect.arrayContaining([target.__id, disguise.__id]));
    expect(hidden.delObjIds).not.toContain(teammate.__id);
    expect(ids(hidden)).not.toContain(target.__id);
    expect(hidden.xrayTargets).toEqual([]);
    const revealed = readUpdate(xray);
    expect(ids(revealed)).toContain(target.__id);
    expect(revealed.xrayTargets).toEqual([{ id: target.__id, smoke: true }]);

    xray.removePerk("xray_vision");
    const revoked = readUpdate(xray);
    expect(revoked.delObjIds).toContain(target.__id);
    expect(ids(revoked)).not.toContain(target.__id);
    expect(revoked.xrayTargets).toEqual([]);

    for (const smoke of game.smokeBarn.smokes) smoke.destroy();
    const clear = readUpdate(viewer);
    expect(clear.fullObjects.map((obj) => obj.__id)).toContain(target.__id);
    expect(clear.xrayTargets).toEqual([]);
});

test.each(["tree", "bush", "roof", "other floor"])("%s conceals enemies and gets a white X-Ray outline", (cover) => {
    const game = createGame(TeamMode.Squad, "test_normal");
    const viewer = game.playerBarn.addTestPlayer({ pos: v2.create(50, 50) });
    const target = game.playerBarn.addTestPlayer({ pos: v2.create(62, 50) });
    if (cover === "tree") game.map.genObstacle("tree_01", v2.create(58, 50), 0, 0, 1);
    else if (cover === "bush") game.map.genObstacle("bush_01", target.pos);
    else if (cover === "roof") game.map.genBuilding("outhouse_01", target.pos, 0, 0);
    else target.layer = 1;

    const hidden = readUpdate(viewer);
    expect(ids(hidden)).not.toContain(target.__id);
    expect(hidden.xrayTargets).toEqual([]);
    viewer.addPerk("xray_vision", false);
    const revealed = readUpdate(viewer);
    expect(ids(revealed)).toContain(target.__id);
    expect(revealed.xrayTargets).toEqual([{ id: target.__id, smoke: false }]);
    if (cover === "bush") {
        game.smokeBarn.addEmitter(target.pos, target.layer);
        game.smokeBarn.update(0.1);
        expect(readUpdate(viewer).xrayTargets).toEqual([{ id: target.__id, smoke: true }]);
    }
});

test("X-Ray cannot reveal covered enemies beyond its range, even with a long-range scope", () => {
    const game = createGame(TeamMode.Squad, "test_normal");
    const viewer = game.playerBarn.addTestPlayer({ pos: v2.create(40, 50) });
    const target = game.playerBarn.addTestPlayer({ pos: v2.create(93, 50) });
    viewer.addPerk("xray_vision", false);
    viewer.zoom = 68;
    viewer.client.update(0.25);
    expect(ids(readUpdate(viewer))).toContain(target.__id);
    game.map.genObstacle("bush_01", target.pos);
    const covered = readUpdate(viewer);
    expect(ids(covered)).not.toContain(target.__id);
    expect(covered.xrayTargets).toEqual([]);
});

test("a roof does not conceal enemies when the viewer is already inside", () => {
    const game = createGame(TeamMode.Squad, "test_normal");
    const viewer = game.playerBarn.addTestPlayer({ pos: v2.create(60, 51) });
    const target = game.playerBarn.addTestPlayer({ pos: v2.create(63, 51) });
    game.map.genBuilding("outhouse_01", v2.create(62, 50), 0, 0);
    const update = readUpdate(viewer);
    expect(ids(update)).toContain(target.__id);
    expect(update.xrayTargets).toEqual([]);
});

test("non-visible faction status changes don't include the enemy's position", () => {
    const game = createGame(TeamMode.Squad, "test_faction");
    const viewer = game.playerBarn.addTestPlayer({ pos: v2.create(50, 50) });
    const target = game.playerBarn.addTestPlayer({ pos: v2.create(62, 50) });
    expect(viewer.teamId).not.toBe(target.teamId);
    game.map.genObstacle("bush_01", target.pos);
    target.playerStatusDirty = true;
    game.playerBarn.playerStatusTicker = game.playerBarn.playerStatusRate + 1;

    const update = readUpdate(viewer);
    expect(update.playerStatus[game.playerBarn.players.indexOf(target)]).toMatchObject({
        hasData: true,
        visible: false,
        pos: { x: 0, y: 0 },
    });
});
