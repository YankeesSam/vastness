import { describe, expect, it } from "vitest";
import { CSP } from "./csp";

describe("content security policy", () => {
  it("VN-WEB-007: does not restrict who may frame the app (frame-ancestors would be ignored in a meta tag)", () => {
    expect(CSP).not.toContain("frame-ancestors");
    expect(CSP).toContain("default-src 'self'"); // what the page itself may load stays strict (VN-GEN-009)
  });
});
