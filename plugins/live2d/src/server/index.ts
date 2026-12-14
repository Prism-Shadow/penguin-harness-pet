import { Component } from "@prismshadow/penguin-core/plugin";
import type { Plugin } from "@prismshadow/penguin-core/plugin";

// No model directory, SDK, pet state, or HTTP routes in the host.
@Component({
  contributes: {
    "PluginLibraryModule.cards": [
      {
        id: "live2d.card",
        title: "Live2D",
        titleZh: "Live2D",
        descriptionZh: "为应用提供可复用的形象驱动注册表。按需安装 Cubism 或 Coopanion 驱动。",
        shortDescription: "Shared figure drivers for Penguin applications.",
        shortDescriptionZh: "供应用共用的形象驱动。",
        category: "pet",
        preinstall: false,
      },
    ],
    "PluginConfigProvider.groups": [{ id: "live2d", title: "Live2D", properties: {} }],
  },
})
export class Live2D {}
const plugin: Plugin = { modules: [Live2D] };
export default plugin;
