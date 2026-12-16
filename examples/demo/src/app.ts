import {
  Accounts,
  AuditLog,
  Confirmations,
  McpTools,
  type Handler,
  OAuthServer,
  PasswordLinks,
  PasswordSignIn,
  type RequestInfo,
  Rescue,
  Rights,
  SecondFactor,
  type ServerKey,
  Sessions,
  SignInAs,
  SignInFlow,
  SignInGuard,
  type Store,
  chain,
  logRoutes,
  mcpRoutes,
  oauthRoutes,
  pageRoutes,
  sessionOf,
} from "@basis-app/server";

/**
 * A demo pantry with an MCP endpoint (#29), made-up data only. Everything an app needs from
 * `@basis-app/server` is in this file: accounts, sign-in pages, OAuth for connectors, rights per tool, a
 * tool that changes something only after confirmation, and the log.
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
  secondFactor: SecondFactor;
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
  const oauth = new OAuthServer(store, log, {
    issuer,
    resourceName: "Demo pantry",
    // The demo has no Workbench to open pairing in, so it accepts every new AI assistant (#299).
    pairing: "open",
    clock,
  });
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
  // An admin may sign in as another person for up to an hour, visibly and logged (#347).
  const signInAs = new SignInAs({ store, log, clock, sessions });

  const rights = new Rights(store, log, clock);
  const confirmations = new Confirmations(store, log, clock, rights);

  const pantry = async () => (await store.settings.get<PantryItem[]>("demo.pantry")) ?? START;

  // Each tool once: name for rights and the log, what the assistant sees, and what it does.
  const tools = new McpTools(rights, [
    {
      name: "pantry.list",
      mcpName: "list_pantry",
      title: { en: "See the pantry", de: "Vorrat ansehen" },
      description: "Lists what is in the demo pantry.",
      kind: "read",
      run: async () => (await pantry()).map((p) => `${p.amount} × ${p.item}`).join("\n"),
    },
    {
      name: "pantry.add",
      mcpName: "add_to_pantry",
      title: { en: "Add to the pantry", de: "Vorrat ergänzen" },
      description:
        "Adds an item to the demo pantry. The first call returns a preview; show it to the person and call again with the confirmation once they agree.",
      kind: "write",
      // Write only after confirmation unless an admin says otherwise.
      level: "confirm",
      inputSchema: {
        type: "object",
        properties: {
          item: { type: "string", minLength: 1, maxLength: 60 },
          amount: { type: "integer", minimum: 1, maximum: 99 },
        },
        required: ["item", "amount"],
        additionalProperties: false,
      },
      summary: (input) => input,
      preview: async ({ item, amount }) => `Would add ${amount} × ${item}.`,
      run: async (input) => {
        const { item, amount } = input as unknown as PantryItem;
        const list = await pantry();
        const found = list.find((p) => p.item.toLowerCase() === item.toLowerCase());
        if (found) found.amount += amount;
        else list.push({ item, amount });
        await store.settings.set("demo.pantry", list);
        return `Added ${amount} × ${item}.`;
      },
    },
  ]);

  const mcp = mcpRoutes({
    oauth,
    rights,
    confirmations,
    log,
    tools,
    server: { name: "demo-pantry", version: "0.0.0" },
  });

  // The log as JSON for the signed-in person (admins see every entry): `/api/log?action=tool.call` shows the
  // preview and the confirmed run of `add_to_pantry`.
  const infos = new WeakMap<Request, RequestInfo>();
  const logApi = logRoutes({
    log,
    authenticate: async (req) => {
      const info = infos.get(req);
      return info ? ((await sessionOf(sessions, req, info))?.actor ?? null) : null;
    },
  });
  const logs: Handler = async (req, info) => {
    infos.set(req, info);
    return (await logApi(req)) ?? null;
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
      logs,
      pageRoutes({
        site: "Demo pantry",
        flow,
        sessions,
        oauth,
        links,
        signInAs,
        home: "/account",
        account: { accounts, passwords: password, secondFactor },
        brand: { accent: "#2f6f4f" },
        ...(rescue ? { rescue } : {}),
      }),
      home,
    ),
    accounts,
    password,
    secondFactor,
    oauth,
    rights,
    log,
    rescue,
    links,
  };
}
