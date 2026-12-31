const { apkComponents } = await import("/tmp/s/inventory.ts");
const { componentGraph, componentRef } = await import("/tmp/s/versions.ts");
const list = apkComponents();
const graph = componentGraph(list);
const short = (r) => r.replace(/^apk:(.*)@.*$/u, "$1");
console.log(list.length, "packages, no way:", list.filter((c) => !graph.waysTo(componentRef(c)).length).map((c) => c.name).join(" ") || "none");
for (const c of list) console.log(c.name, "|", c.licence, "|", c.origin, "|", graph.waysTo(componentRef(c)).map((w) => w.map(short).join(">")).join(" ; "));
