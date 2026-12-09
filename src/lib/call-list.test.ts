import { describe, expect, it } from "vitest";
import { activityDropped, rankCalls, type RankedCall } from "./call-list";

const row = (o: Partial<RankedCall>): RankedCall => ({
  customerId: "c1",
  name: "A",
  reason: "owes",
  detail: "",
  amountAtStake: null,
  urgencyDays: null,
  contact: { name: null, phone: null, email: null },
  project: "proptech" as RankedCall["project"],
  ...o,
});

describe("activityDropped", () => {
  it("true when halved or worse", () => expect(activityDropped({ current: 4, previous: 10 })).toBe(true));
  it("false when drop is small", () => expect(activityDropped({ current: 6, previous: 10 })).toBe(false));
  it("false below the base", () => expect(activityDropped({ current: 0, previous: 3 })).toBe(false));
});

describe("rankCalls", () => {
  it("owes before at_risk regardless of amount", () => {
    const r = rankCalls([
      row({ customerId: "a", reason: "at_risk", amountAtStake: 999 }),
      row({ customerId: "b", reason: "owes", amountAtStake: 1 }),
    ]);
    expect(r.map((x) => x.customerId)).toEqual(["b", "a"]);
  });
  it("larger amount first within owes", () => {
    const r = rankCalls([
      row({ customerId: "s", amountAtStake: 20_000 }),
      row({ customerId: "l", amountAtStake: 180_000 }),
    ]);
    expect(r.map((x) => x.customerId)).toEqual(["l", "s"]);
  });
  it("dedupes keeping owes over grow", () => {
    const r = rankCalls([row({ reason: "grow" }), row({ reason: "owes" })]);
    expect(r).toHaveLength(1);
    expect(r[0].reason).toBe("owes");
  });
  it("same customer id in different projects is kept", () => {
    const r = rankCalls([row({ project: "hrms" }), row({ project: "est" })]);
    expect(r).toHaveLength(2);
  });
  it("urgency ascending then name, nulls last", () => {
    const r = rankCalls([
      row({ customerId: "n", name: "N", urgencyDays: null }),
      row({ customerId: "u5", name: "B", urgencyDays: 5 }),
      row({ customerId: "u1", name: "C", urgencyDays: -3 }),
    ]);
    expect(r.map((x) => x.customerId)).toEqual(["u1", "u5", "n"]);
  });
  it("caps", () => {
    const r = rankCalls([row({ customerId: "1" }), row({ customerId: "2" }), row({ customerId: "3" })], 2);
    expect(r).toHaveLength(2);
  });
});
