import { signInHeaders, signInRedirect } from "./sign-in.js";

describe("sign-in marker (#183)", () => {
  it("marks only 401", () => {
    expect(signInHeaders(401)).toEqual({ "X-Sign-In": "/signin" });
    expect(signInHeaders(403)).toEqual({});
  });
  it("sends page requests to the sign-in page and back", () => {
    const res = signInRedirect(new Request("https://demo.example/pantry/list?sort=name"));
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("/signin?next=%2Fpantry%2Flist%3Fsort%3Dname");
  });
});
