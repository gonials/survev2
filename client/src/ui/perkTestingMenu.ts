import $ from "jquery";
import { PerkDefs } from "../../../shared/defs/gameObjects/perkDefs.ts";
import type { ConfigManager } from "../config.ts";
import { helpers } from "../helpers.ts";
import type { Localization } from "./localization.ts";
import { MenuModal } from "./menuModal.ts";

const MAX_SELECTED_PERKS = 4;
const NEW_PERKS = new Set(["xray_vision"]);

export class PerkTestingMenu {
    modal = new MenuModal($("#modal-perk-testing"));
    selected: Set<string>;

    constructor(
        config: ConfigManager,
        private localization: Localization,
        onStart: () => void,
    ) {
        this.selected = new Set(config.get("perkTestingPerks")?.filter((perk) => PerkDefs[perk]));

        $("#btn-perk-testing-clear").on("click", () => {
            this.selected.clear();
            this.refresh();
        });
        $("#btn-perk-testing-start").on("click", () => {
            config.set("perkTestingPerks", [...this.selected]);
            this.modal.hide();
            onStart();
        });
        $("#perk-testing-list").on("click", ".perk-testing-option", (e) => {
            const type = e.currentTarget.dataset.perk!;
            if (!this.selected.delete(type) && this.selected.size < MAX_SELECTED_PERKS) this.selected.add(type);
            this.refresh();
        });
    }

    show() {
        const newList = $("#perk-testing-list-new").empty();
        const ogList = $("#perk-testing-list-og").empty();
        const perks = Object.entries(PerkDefs)
            .filter(([type]) => type !== "halloween_mystery")
            .map(([type, def]) => ({ type, name: this.localization.translate(`game-${type}`) || def.name }))
            .sort((a, b) => a.name.localeCompare(b.name));

        for (const { type, name } of perks) {
            $("<div/>", { class: "perk-testing-option", "data-perk": type })
                .append($("<img/>", { src: helpers.getSvgFromGameType(type), alt: name }), $("<span/>").text(name))
                .appendTo(NEW_PERKS.has(type) ? newList : ogList);
        }
        this.refresh();
        this.modal.show();
    }

    private refresh() {
        $("#perk-testing-count").text(`${this.selected.size} / ${MAX_SELECTED_PERKS}`);
        $("#perk-testing-list .perk-testing-option").each((_idx, el) => {
            $(el).toggleClass("selected", this.selected.has(el.dataset.perk!));
        });
    }
}
