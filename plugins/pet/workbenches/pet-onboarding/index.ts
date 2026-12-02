import type { WorkbenchPackage, WorkbenchResponse } from "@prismshadow/penguin-server/plugin";

type OnboardingState = {
  completed: boolean;
  petName?: string;
  completedAt?: string;
};

export default {
  modules: {
    Workbench: {
      create({ use }) {
        const host = use.host;
        const read = (): OnboardingState => {
          const raw = host.getState() as Partial<OnboardingState> | null;
          return {
            completed: raw?.completed === true,
            ...(typeof raw?.petName === "string" ? { petName: raw.petName } : {}),
            ...(typeof raw?.completedAt === "string" ? { completedAt: raw.completedAt } : {}),
          };
        };
        return {
          api: {
            main: {
              async handle(req): Promise<WorkbenchResponse> {
                if (req.method === "GET" && req.path === "/status") {
                  return { body: read() };
                }
                if (req.method === "POST" && req.path === "/complete") {
                  const body = (req.body ?? {}) as Record<string, unknown>;
                  const petName = typeof body.name === "string" ? body.name.trim() : undefined;
                  const next: OnboardingState = {
                    completed: true,
                    ...(petName ? { petName } : {}),
                    completedAt: new Date().toISOString(),
                  };
                  await host.setState(next);
                  return { body: next };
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
