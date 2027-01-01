// A small client for the GitHub REST API, for the scripts on labels and issues. No dependencies.
export function github(token, repo) {
  async function api(method, path, body) {
    const url = path.startsWith("/repos/") ? path : `/repos/${repo}${path}`;
    const res = await fetch(`https://api.github.com${url}`, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        accept: "application/vnd.github+json",
        "user-agent": "basis-app-labels",
        ...(body ? { "content-type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`${method} ${url}: ${res.status} ${await res.text()}`);
    return res.status === 204 ? null : res.json();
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
      headers: { authorization: `Bearer ${token}`, "user-agent": "basis-app-labels" },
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
