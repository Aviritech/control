// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { CallTable, ContactCell, Delta, RevenueStatus } from "./ceo";

afterEach(cleanup);

describe("Delta", () => {
  it("shows an increase", () => {
    render(<Delta value={{ current: 12, previous: 10 }} />);
    expect(screen.getByText("▲ 20%")).toBeTruthy();
  });
  it("shows new when there was nothing last month", () => {
    render(<Delta value={{ current: 5, previous: 0 }} />);
    expect(screen.getByText("new")).toBeTruthy();
  });
  it("never shows -0%", () => {
    const { container } = render(<Delta value={{ current: 9999, previous: 10000 }} />);
    expect(container.textContent).not.toContain("-0");
    expect(container.textContent).toContain("0%");
  });
});

describe("ContactCell", () => {
  it("says so when there is no contact", () => {
    render(<ContactCell contact={{ name: null, phone: null, email: null }} />);
    expect(screen.getByText("No contact on file")).toBeTruthy();
  });
  it("links the phone and email", () => {
    render(<ContactCell contact={{ name: "Ada", phone: "08031234567", email: "a@b.co" }} />);
    expect(screen.getByRole("link", { name: "08031234567" }).getAttribute("href")).toBe("tel:08031234567");
    expect(screen.getByRole("link", { name: "a@b.co" }).getAttribute("href")).toBe("mailto:a@b.co");
  });
});

describe("RevenueStatus", () => {
  it("shows Not billing yet, never ₦0", () => {
    const { container } = render(
      <RevenueStatus revenue={{ status: "not_billing", base: { title: "Customer base", rows: [{ label: "Estates", value: 3 }] } }} />,
    );
    expect(screen.getByText("Not billing yet")).toBeTruthy();
    expect(container.textContent).not.toContain("₦0");
  });
});

describe("CallTable", () => {
  it("encodes the customer id in the link", () => {
    render(
      <CallTable
        showProject={false}
        rows={[
          {
            customerId: "a/b?c#d",
            name: "Ada",
            reason: "owes",
            detail: "Owes",
            amountAtStake: 100,
            urgencyDays: null,
            contact: { name: null, phone: null, email: null },
            project: "proptech",
          },
        ]}
      />,
    );
    expect(screen.getByRole("link", { name: "Ada" }).getAttribute("href")).toBe("/projects/proptech/customers/a%2Fb%3Fc%23d");
  });
});
