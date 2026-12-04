import type { WorkbenchPackage, WorkbenchResponse } from "@prismshadow/penguin-server/plugin";

export default {
  modules: {
    Workbench: {
      create() {
        return {
          api: {
            main: {
              async handle(req): Promise<WorkbenchResponse> {
                if (req.method === "GET" && req.path === "/health") {
                  return { body: { ok: true } };
                }
                return { status: 404, body: { error: "not_found" } };
              },
            },
          },
        };
      },
    },
  },
} satisfies WorkbenchPackage;
