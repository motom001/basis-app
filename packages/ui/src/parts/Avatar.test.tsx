import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Avatar, initials } from "./Avatar.js";

afterEach(cleanup);

describe("a person's picture (#578)", () => {
  it("takes the initials of first and last word", () => {
    expect(initials("Lena Marie Muster")).toBe("LM");
    expect(initials("lena@example.org")).toBe("L");
    expect(initials("élodie-ångström")).toBe("ÉÅ");
    expect(initials(" ")).toBe("?");
  });

  it("shows the picture, and the initials without one or when it does not load", () => {
    const { container, rerender } = render(<Avatar name="Lena Muster" />);
    expect(container.textContent).toBe("LM");
    rerender(<Avatar name="Lena Muster" picture="/a.png" />);
    const image = container.querySelector("img")!;
    expect(image.getAttribute("src")).toBe("/a.png");
    fireEvent.error(image);
    expect(container.textContent).toBe("LM");
    rerender(<Avatar name="Lena Muster" picture="/b.png" />);
    expect(container.querySelector("img")).not.toBeNull();
  });
});
