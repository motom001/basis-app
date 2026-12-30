import { released, versionOfBuild } from "./version.ts";

describe("the version of a build", () => {
  const git = (tags: string) => (command: string) =>
    command === "tag" ? tags : "1a2b3c4d5e6f7a8b9c0d1a2b3c4d5e6f7a8b9c0d";

  it("is the plain number for a release, and a short commit behind it in between", () => {
    expect(released).toMatch(/^\d+\.\d+\.\d+$/u);
    expect(versionOfBuild(git(`v${released}`), "")).toBe(released);
    expect(versionOfBuild(git(""), "")).toBe(`${released}+1a2b3c4`);
  });

  it("takes the version it is given, and does without git", () => {
    expect(versionOfBuild(git(""), "0.9.1-next.5")).toBe("0.9.1-next.5");
    const none = () => {
      throw new Error("no git");
    };
    expect(versionOfBuild(none, "")).toBe(released);
  });
});
