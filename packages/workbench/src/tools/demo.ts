/**
 * A made-up OpenAPI description, as `restRoutes` of `@basis-app/server` serves it, for tests, screenshots and the
 * showcase: a shelf and a wallbox with two connections. No real data.
 */
import type { OpenApiDocument } from "./tools.js";

const result = {
  "200": {
    description: "Done.",
    content: { "application/json": { schema: { $ref: "#/components/schemas/Result" } } },
  },
};

export const DEMO_OPENAPI: OpenApiDocument = {
  info: { title: "Demo house", version: "1.0.0" },
  servers: [{ url: "https://home.example.org/rest/v1" }],
  tags: [
    { name: "shelf", description: "Shelf" },
    { name: "wallbox", description: "Wallbox" },
  ],
  paths: {
    "/shelf/list": {
      get: {
        operationId: "shelf_list",
        summary: "See the shelf",
        description: "Lists what lies on the shelf, newest first.",
        tags: ["shelf"],
        parameters: [
          {
            name: "limit",
            in: "query",
            required: false,
            description: "At most this many.",
            schema: { type: "integer", minimum: 1, description: "At most this many." },
          },
          { name: "full", in: "query", required: false, schema: { type: "boolean" } },
        ],
        responses: result,
        "x-tool": "shelf.list",
        "x-rights": "shelf.list",
        "x-decision": "allow",
      },
    },
    "/shelf/add": {
      post: {
        operationId: "shelf_add",
        summary: "Put on the shelf",
        description: "Puts an item on the shelf.",
        tags: ["shelf"],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: { item: { type: "string", minLength: 1 } },
                required: ["item"],
                additionalProperties: false,
              },
            },
          },
        },
        responses: result,
        "x-tool": "shelf.add",
        "x-rights": "shelf.add",
        "x-decision": "confirm",
      },
    },
    "/wallbox/@garage/status": {
      get: {
        operationId: "wallbox_status__garage",
        summary: "Wallbox status",
        description: "Tells whether the car charges.\n\nConnection: Garage.",
        tags: ["wallbox"],
        responses: result,
        "x-tool": "wallbox.status",
        "x-rights": "wallbox.@garage.status",
        "x-decision": "allow",
        "x-instance": { id: "garage", name: "Garage" },
      },
    },
    "/wallbox/@carport/status": {
      get: {
        operationId: "wallbox_status__carport",
        summary: "Wallbox status",
        description: "Tells whether the car charges.\n\nConnection: Carport.",
        tags: ["wallbox"],
        responses: result,
        "x-tool": "wallbox.status",
        "x-rights": "wallbox.@carport.status",
        "x-decision": "allow",
        "x-instance": { id: "carport", name: "Carport" },
      },
    },
  },
};

/** Whose eyes the demo admin may look through: Lea, and Claude approved by Lea. */
export const DEMO_TOOL_VIEWERS = {
  people: [
    { id: "demo-admin", name: "Ada Demo" },
    { id: "demo-lea", name: "Lea Demo" },
  ],
  assistants: [{ id: "connection:demo-claude", app: "Claude", person: "Lea Demo" }],
};

/** A made-up answer of a demo read tool. */
export function demoToolAnswer(
  path: string,
  query: URLSearchParams,
): { text: string; data?: Record<string, unknown> } | null {
  if (path === "/shelf/list") {
    const items = ["Rice", "Beans", "Lentils"].slice(0, Number(query.get("limit") ?? 3) || 3);
    return { text: `${items.length} items on the shelf: ${items.join(", ")}.`, data: { items } };
  }
  const box = /^\/wallbox\/@(garage|carport)\/status$/u.exec(path);
  if (box)
    return {
      text: `${box[1] === "garage" ? "Garage" : "Carport"}: idle, 11 kW ready.`,
      data: { state: "idle", kw: 11 },
    };
  return null;
}
