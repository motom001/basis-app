import { describe, expect, it } from "vitest";
import { checkApp, imagePage } from "./check.js";
import { channelOf, registryLatestVersion } from "./registry.js";

/** A made-up registry: the tag's index needs an anonymous token, as on ghcr.io. */
function fakeRegistry(versions: Record<string, string | undefined>, calls: string[] = []) {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push(url);
    if (url.startsWith("https://registry.example.org/token"))
      return Response.json({ token: "demo-anonymous-token" });
    const auth = new Headers(init?.headers).get("authorization");
    if (auth !== "Bearer demo-anonymous-token")
      return new Response(null, {
        status: 401,
        headers: {
          "www-authenticate":
            'Bearer realm="https://registry.example.org/token",service="registry.example.org",scope="repository:demo/app:pull"',
        },
      });
    const tag = url.split("/manifests/")[1]!;
    if (!(tag in versions)) return new Response(null, { status: 404 });
    const version = versions[tag];
    return Response.json({
      schemaVersion: 2,
      manifests: [],
      ...(version ? { annotations: { "org.opencontainers.image.version": version } } : {}),
    });
  }) as typeof fetch;
}

describe("the newest version from the image registry", () => {
  it("tells the channel from the version", () => {
    expect(channelOf("0.0.1-next.202612131900")).toBe("next");
    expect(channelOf("1.2.0-beta.3")).toBe("beta");
    expect(channelOf("1.2.0")).toBe("latest");
  });

  it("reads the version of the channel's index with an anonymous token, and keeps it", async () => {
    const calls: string[] = [];
    let clock = 0;
    const latest = registryLatestVersion({
      image: "registry.example.org/demo/app",
      version: "0.0.1-next.202612131800",
      fetch: fakeRegistry({ next: "0.0.1-next.202612131900", latest: "1.0.0" }, calls),
      now: () => clock,
    });
    expect(await latest()).toBe("0.0.1-next.202612131900");
    expect(calls).toEqual([
      "https://registry.example.org/v2/demo/app/manifests/next",
      "https://registry.example.org/token?service=registry.example.org&scope=repository%3Ademo%2Fapp%3Apull",
      "https://registry.example.org/v2/demo/app/manifests/next",
    ]);
    clock += 60_000;
    expect(await latest()).toBe("0.0.1-next.202612131900");
    expect(calls).toHaveLength(3);
  });

  it("gives null without the annotation and throws when the tag is missing", async () => {
    const plain = registryLatestVersion({
      image: "registry.example.org/demo/app",
      version: "1.0.0",
      fetch: fakeRegistry({ latest: undefined }),
    });
    expect(await plain()).toBeNull();
    const none = registryLatestVersion({
      image: "registry.example.org/demo/app",
      version: "1.0.0-beta.1",
      fetch: fakeRegistry({}),
    });
    await expect(none()).rejects.toThrow("404");
  });

  it("is the app line of the version check when the app passes it", async () => {
    const build = {
      name: "Demo app",
      version: "0.0.1-next.202612131800",
      image: "registry.example.org/demo/app",
    };
    const latest = registryLatestVersion({
      image: build.image,
      version: build.version,
      fetch: fakeRegistry({ next: "0.0.1-next.202612131900" }),
    });
    const line = await checkApp(
      async () => {
        throw new Error("GitHub is not asked");
      },
      build,
      latest,
    );
    expect(line).toMatchObject({
      latest: "0.0.1-next.202612131900",
      status: "newer",
      source: "https://registry.example.org/demo/app",
    });
  });

  it("links the image's web page, never the bare image name", () => {
    expect(imagePage("ghcr.io/motom001/custoshome", "motom001/custoshome")).toBe(
      "https://github.com/motom001/custoshome/pkgs/container/custoshome",
    );
    expect(imagePage("ghcr.io/owner/app:next")).toBe(
      "https://github.com/owner/app/pkgs/container/app",
    );
    expect(imagePage("registry.example.org:5000/demo/app:1.0")).toBe(
      "https://registry.example.org:5000/demo/app",
    );
    expect(imagePage(undefined, "owner/app")).toBe("https://github.com/owner/app");
    expect(imagePage(undefined)).toBe("");
  });
});
