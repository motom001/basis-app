import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: "ui",
          globals: true,
          environment: "jsdom",
          include: ["packages/ui/src/**/*.test.ts?(x)"],
        },
      },
      {
        test: {
          name: "server",
          globals: true,
          environment: "node",
          include: ["packages/server/src/**/*.test.ts"],
        },
      },
      {
        test: {
          name: "packages",
          globals: true,
          environment: "node",
          include: ["packages/packages/src/**/*.test.ts"],
        },
      },
    ],
  },
});
