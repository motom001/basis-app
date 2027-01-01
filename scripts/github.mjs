// A small client for the GitHub REST API, for the scripts that run in workflows. No dependencies.
export function github(token, repo) {
  async function api(method, path, body) {
    const url = path.startsWith("/repos/") ? path : `/repos/${repo}${path}`;
    const res = await fetch(`https://api.github.com${url}`, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        accept: "application/vnd.github+json",
        "user-agent": "basis-app",
        ...(body ? { "content-type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (res.status === 404) return null;
    const text = await res.text();
    if (!res.ok) {
      const error = new Error(`${method} ${url}: ${res.status} ${text}`);
      throw Object.assign(error, { status: res.status });
    }
    return text ? JSON.parse(text) : null;
  }
  /** Every page of a list (100 per page). */
  async function all(path) {
    const items = [];
    for (let page = 1; ; page++) {
      const sep = path.includes("?") ? "&" : "?";
      const batch = (await api("GET", `${path}${sep}per_page=100&page=${page}`)) ?? [];
      items.push(...batch);
      if (batch.length < 100) return items;
    }
  }
  /** One query to the GraphQL API, for what REST does not tell. */
  async function graphql(query, variables) {
    const res = await fetch("https://api.github.com/graphql", {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "user-agent": "basis-app" },
      body: JSON.stringify({ query, variables }),
    });
    if (!res.ok) throw new Error(`GraphQL: ${res.status} ${await res.text()}`);
    const { data, errors } = await res.json();
    if (errors) throw new Error(`GraphQL: ${errors[0].message}`);
    return data;
  }
  return { api, all, graphql };
}

/** Reads GITHUB_TOKEN and GITHUB_REPOSITORY, or stops with a clear message. */
export function fromEnv() {
  const token = process.env.GITHUB_TOKEN;
  const repo = process.env.GITHUB_REPOSITORY;
  if (!token || !repo) throw new Error("GITHUB_TOKEN and GITHUB_REPOSITORY are needed");
  return { ...github(token, repo), repo };
}
