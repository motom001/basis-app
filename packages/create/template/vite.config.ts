/**
 * `npm run dev`: one process and one address for the page and the server. Vite restarts by itself
 * when a file of the server changes, because this file imports it.
 */
import { fromNode, toNode } from "@basis-app/server";
import { defineConfig, type Plugin } from "vite";
import { APP } from "./shared/app.ts";
import { port } from "./server/settings.ts";
import { startApp } from "./server/start.ts";
import { released, versionOfBuild } from "./server/version.ts";

const appServer = (): Plugin => ({
  name: "app-server",
  apply: "serve",
  async configureServer(vite) {
    const { app, signIn } = await startApp({ demo: true });
    console.log(`\n  ${APP.name}, sign in: ${signIn}`);
    vite.middlewares.use((req, res, next) => {
      const answer = async () => {
        const { request, info } = fromNode(req);
        const response = await app.handler(request, info);
        // What the app does not answer (the page and its sources) is Vite's.
        if (response) await toNode(response, res);
        else next();
      };
      answer().catch(next);
    });
  },
});

/** Writes the version beside the page, so the server says the same as the page. */
const versionFile = (version: string): Plugin => ({
  name: "version-file",
  apply: "build",
  generateBundle() {
    this.emitFile({ type: "asset", fileName: "version.txt", source: `${version}\n` });
  },
});

export default defineConfig(({ command }) => {
  const version = command === "build" ? versionOfBuild() : released;
  return {
    plugins: [appServer(), versionFile(version)],
    define: { "import.meta.env.VITE_VERSION": JSON.stringify(version) },
    server: { port, strictPort: true },
    // The Workbench comes in one piece; the page is for signed-in people, who load it once.
    build: { chunkSizeWarningLimit: 1000 },
  };
});
