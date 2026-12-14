/**
 * `PetWebModule` — the pet plugin's Web UI Module.
 *
 * Contributes the persistent pet stage overlay to `WebAppModule.layers` and the `/pet`
 * dashboard page to WebAppModule. The Live2D runtime owns official figure
 * drivers. The old local slot is retained for Pet-specific third-party extensions.
 */
import { createElement, type ComponentType } from "react";
import { Bind, Module, Provide, Use, type ClassCtx } from "@prismshadow/penguin-core/kernel";
import {
  Live2DSource,
  clearPetFigureDrivers,
  PetFigureDrivers,
  registerPetFigureDriver,
  type CreatePetFigure,
  type PetFigureDriverContribution,
} from "./contract.js";
import { PetEmbedPage, PetPage } from "./pet-dashboard.js";
import { PetStageLayer } from "./stage-layer.js";

@Module({
  contributes: {
    "WebAppModule.serverModules": [{ id: "pet.server", module: "Pet" }],
    "WebAppModule.layers": [{ id: "pet.layer", order: 30 }],
    "WebAppModule.pages": [
      {
        id: "pet.page",
        key: "pet",
        path: "/pet",
        frame: "shell",
        nav: "none",
        admin: false,
        released: true,
        order: 95,
        title: "Pet",
        titleZh: "宠物",
      },
      {
        id: "pet.embed",
        key: "pet-embed",
        path: "/pet/embed",
        frame: "bare",
        nav: "none",
        admin: false,
        released: true,
        order: 96,
        title: "Pet",
        titleZh: "宠物",
      },
    ],
  },
})
export class PetWebModule {
  @Use() live2d!: Live2DSource;
  @Provide() drivers!: PetFigureDrivers;
  @Bind("pet.layer") layer: ComponentType = PetStageLayer;
  @Bind("pet.page") page: ComponentType = PetPage;
  @Bind("pet.embed") embedPage: ComponentType = PetEmbedPage;

  setup({ contributions }: ClassCtx) {
    const instanceDrivers = new Map<string, CreatePetFigure>();
    clearPetFigureDrivers();
    for (const entry of contributions.drivers ?? []) {
      const data = entry.data as unknown as PetFigureDriverContribution;
      const code = entry.code as CreatePetFigure | undefined;
      if (typeof data?.driver === "string" && typeof code === "function") {
        instanceDrivers.set(data.driver, code);
        registerPetFigureDriver(data.driver, code);
      }
    }
    for (const id of this.live2d?.listLive2D() ?? []) {
      const factory = this.live2d.resolveLive2D(id);
      if (!factory) continue;
      instanceDrivers.set(id, factory);
      registerPetFigureDriver(id, factory);
    }
    const drivers: PetFigureDrivers = {
      resolve: (driver: string) => instanceDrivers.get(driver),
      list: () => [...instanceDrivers.keys()],
    };
    this.drivers = drivers;
    this.layer = function BoundPetStageLayer() {
      return createElement(PetStageLayer, { drivers });
    };
  }
}
