import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Dialog } from "../dialog/Dialog.js";
import { SetupForm, SetupFrame } from "../setup/Setup.js";
import { Button } from "./Button.js";
import { StepActions, useStepStart } from "./StepActions.js";

afterEach(cleanup);

const names = (within: Element) => [...within.querySelectorAll("button")].map((b) => b.textContent);

describe("StepActions", () => {
  const actions = (
    <StepActions hint="One thing is missing">
      <Button>Back</Button>
      <Button kind="primary">Continue</Button>
    </StepActions>
  );

  it("is a bar of its own on a page", () => {
    const { container } = render(actions);
    const bar = container.querySelector(".ba-step-actions")!;
    expect(bar.textContent).toContain("One thing is missing");
    expect(names(bar)).toEqual(["Back", "Continue"]);
  });

  it("fills the foot of a dialog, wherever in the content it stands", () => {
    render(
      <Dialog title="Install" history={false}>
        <section>{actions}</section>
        <p>Below</p>
      </Dialog>,
    );
    expect(names(document.querySelector(".ba-dialog__body")!)).toEqual([]);
    expect(names(document.querySelector(".ba-step-foot")!)).toEqual(["Back", "Continue"]);
  });

  it("leaves the foot of a dialog empty without it", () => {
    render(
      <Dialog title="Install" history={false}>
        <p>Text</p>
      </Dialog>,
    );
    expect(document.querySelector(".ba-step-foot")!.childNodes).toHaveLength(0);
  });

  it("the setup: Continue in the foot still sends the form", () => {
    const next = vi.fn();
    render(
      <SetupFrame
        brand="Pinboard"
        steps={[{ id: "a", label: "A" }]}
        current="a"
        title="Your account"
      >
        <SetupForm onNext={next} onBack={() => {}} />
      </SetupFrame>,
    );
    expect(names(document.querySelector(".ba-setup__foot")!)).toEqual(["Back", "Continue"]);
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(next).toHaveBeenCalledOnce();
  });
});

function Steps({ step }: { step: number }) {
  const start = useStepStart<HTMLDivElement>(step);
  return (
    <div data-testid="scroller" style={{ overflowY: "auto" }}>
      <div ref={start} tabIndex={-1}>
        Step {step}
      </div>
    </div>
  );
}

describe("useStepStart", () => {
  it("scrolls to the top and takes the focus on a new step only", () => {
    const { rerender } = render(<Steps step={1} />);
    const box = screen.getByTestId("scroller");
    box.scrollTop = 200;
    rerender(<Steps step={1} />);
    expect(box.scrollTop).toBe(200);
    expect(document.activeElement).toBe(document.body);
    rerender(<Steps step={2} />);
    expect(box.scrollTop).toBe(0);
    expect(document.activeElement).toBe(screen.getByText("Step 2"));
  });
});
