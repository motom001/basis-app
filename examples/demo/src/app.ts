import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import {
  Accounts,
  AuditLog,
  Confirmations,
  type Handler,
  OAuthServer,
  type OAuthAccess,
  PasswordLinks,
  PasswordSignIn,
  Rescue,
  Rights,
  SecondFactor,
  type ServerKey,
  Sessions,
  SignInFlow,
  SignInGuard,
  type Store,
  bearerOf,
  chain,
  insufficientScope,
  oauthRoutes,
  pageRoutes,
  sessionOf,
  unauthorized,
} from "@basis-app/server";
import { z } from "zod";

/**
 * A demo pantry with an MCP endpoint (#29), made-up data only. Everything an app needs from
 * `@basis-app/server` is in this file: accounts, sign-in pages, OAuth for connectors, rights per tool, and a
 * tool that changes something only after confirmation.
 */

export interface PantryItem {
  item: string;
  amount: number;
}

const START: PantryItem[] = [
  { item: "Rice", amount: 2 },
  { item: "Lentils", amount: 1 },
  { item: "Oat flakes", amount: 3 },
];

export interface Demo {
  handler: Handler;
  accounts: Accounts;
  password: PasswordSignIn;
  oauth: OAuthServer;
  rights: Rights;
  log: AuditLog;
  /** Only with `rescueFile`. */
  rescue: Rescue | undefined;
  links: PasswordLinks;
}

export function createDemo(options: {
  store: Store;
  key: ServerKey;
  /** The public https address, for example the tunnel's. */
  issuer: string;
  /** Path of the `RESCUE` file for the emergency access; without it there is none. */
  rescueFile?: string;
  clock?: () => number;
}): Demo {
  const { store, key, issuer } = options;
  const clock = options.clock ?? Date.now;
  const log = new AuditLog(store, clock);
  const accounts = new Accounts(store, log, clock);
  const password = new PasswordSignIn(store, log, clock);
  const sessions = new Sessions(store, log, clock);
  const secondFactor = new SecondFactor(store, log, clock, key, "Demo pantry");
  const flow = new SignInFlow(
    store,
    log,
    clock,
    password,
    secondFactor,
    sessions,
    new SignInGuard(store, log, clock),
  );
  const oauth = new OAuthServer(store, log, { issuer, resourceName: "Demo pantry", clock });
  accounts.onAccessEnded((id) => sessions.endAccount(id));
  accounts.onAccessEnded((id) => oauth.endAccount(id));
  const rescue = options.rescueFile
    ? new Rescue({
        store,
        log,
        clock,
        accounts,
        passwords: password,
        secondFactor,
        file: options.rescueFile,
        publicUrl: issuer,
      })
    : undefined;

  // No mail in the demo: an admin passes invitation and password links on by hand.
  const links = new PasswordLinks({ store, log, clock, passwords: password, publicUrl: issuer });

  const rights = new Rights(store, log, clock, {
    tools: [
      { name: "pantry.list", title: { en: "See the pantry", de: "Vorrat ansehen" }, kind: "read" },
      // Write only after confirmation unless an admin says otherwise.
      {
        name: "pantry.add",
        title: { en: "Add to the pantry", de: "Vorrat ergänzen" },
        kind: "write",
        level: "confirm",
      },
    ],
  });
  const confirmations = new Confirmations(store, log, clock, rights);

  const pantry = async () => (await store.settings.get<PantryItem[]>("demo.pantry")) ?? START;

  /** One MCP server per request (stateless), acting for the person behind the token. */
  function mcpFor(access: OAuthAccess): McpServer {
    const server = new McpServer({ name: "demo-pantry", version: "0.0.0" });
    const through = { scopes: access.scopes };
    server.registerTool(
      "list_pantry",
      {
        title: "List the pantry",
        description: "Lists what is in the demo pantry.",
        annotations: { readOnlyHint: true },
      },
      async () => {
        const result = await confirmations.run({
          actor: access.actor,
          tool: "pantry.list",
          through,
          args: {},
          preview: async () => null,
          run: pantry,
        });
        if (result.status !== "done")
          return { isError: true, content: [{ type: "text", text: "Not allowed." }] };
        return {
          content: [
            { type: "text", text: result.result.map((p) => `${p.amount} × ${p.item}`).join("\n") },
          ],
        };
      },
    );
    server.registerTool(
      "add_to_pantry",
      {
        title: "Add to the pantry",
        description:
          "Adds an item. The first call returns a preview and a confirmation token; show the preview to the person and call again with the same arguments and the token once they agree.",
        inputSchema: {
          item: z.string().min(1).max(60),
          amount: z.number().int().min(1).max(99),
          confirmation: z
            .string()
            .optional()
            .describe("Token from the preview, after the person agreed"),
        },
        annotations: { destructiveHint: false },
      },
      async ({ item, amount, confirmation }) => {
        const args = { item, amount };
        const result = await confirmations.run({
          actor: access.actor,
          tool: "pantry.add",
          through,
          args,
          token: confirmation ?? null,
          summary: args,
          preview: async () => `Would add ${amount} × ${item}.`,
          run: async () => {
            const list = await pantry();
            const found = list.find((p) => p.item.toLowerCase() === item.toLowerCase());
            if (found) found.amount += amount;
            else list.push({ item, amount });
            await store.settings.set("demo.pantry", list);
            return `Added ${amount} × ${item}.`;
          },
        });
        if (result.status === "preview") {
          return {
            content: [
              {
                type: "text",
                text: `${result.preview} Ask the person. If they agree, call add_to_pantry again with the same item and amount and confirmation "${result.token}". The token works once, for 5 minutes.`,
              },
            ],
          };
        }
        if (result.status === "denied") {
          return {
            isError: true,
            content: [
              {
                type: "text",
                text:
                  result.reason === "token"
                    ? "This confirmation does not fit or was used. Ask for a new preview."
                    : "Not allowed.",
              },
            ],
          };
        }
        return { content: [{ type: "text", text: result.result }] };
      },
    );
    return server;
  }

  const mcp: Handler = async (req) => {
    if (new URL(req.url).pathname !== "/mcp") return null;
    const access = await oauth.authenticate(bearerOf(req));
    if (!access) return unauthorized(oauth, bearerOf(req) !== null);
    // Writing includes reading (see `defaultScopeCap`).
    if (!access.scopes.some((s) => s === "mcp:read" || s === "mcp:write")) {
      return insufficientScope(oauth, ["mcp:read"]);
    }
    const transport = new WebStandardStreamableHTTPServerTransport({
      enableJsonResponse: true,
    });
    await mcpFor(access).connect(transport);
    return transport.handleRequest(req);
  };

  const home: Handler = async (req, info) => {
    if (new URL(req.url).pathname !== "/") return null;
    const me = await sessionOf(sessions, req, info);
    if (!me) return new Response(null, { status: 303, headers: { Location: "/signin" } });
    return new Response(null, { status: 303, headers: { Location: "/account" } });
  };

  return {
    handler: chain(
      oauthRoutes(oauth),
      mcp,
      pageRoutes({
        site: "Demo pantry",
        flow,
        sessions,
        oauth,
        links,
        home: "/account",
        account: { accounts, passwords: password, secondFactor },
        brand: { accent: "#2f6f4f" },
        ...(rescue ? { rescue } : {}),
      }),
      home,
    ),
    accounts,
    password,
    oauth,
    rights,
    log,
    rescue,
    links,
  };
}
