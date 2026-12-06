import { describe, expect, it } from "vitest";

import { buildCsp, createNonce } from "@/lib/http/csp";

const directive = (csp: string, name: string) =>
  csp
    .split("; ")
    .find((d) => d.startsWith(`${name} `))
    ?.slice(name.length + 1)
    .split(" ") ?? [];

describe("content security policy (10.2)", () => {
  const prod = buildCsp("abc123", { supabaseUrl: "https://xyz.supabase.co", dev: false });
  const dev = buildCsp("abc123", { supabaseUrl: "http://127.0.0.1:54321", dev: true });

  it("only runs our scripts and scripts with this request's nonce", () => {
    expect(directive(prod, "script-src")).toEqual(["'self'", "'nonce-abc123'", "'strict-dynamic'"]);
    expect(prod).not.toContain("unsafe-eval");
    expect(directive(prod, "script-src")).not.toContain("'unsafe-inline'");
  });
  it("allows eval only in development", () => {
    expect(directive(dev, "script-src")).toContain("'unsafe-eval'");
  });
  it("can't be framed, has no plugins and keeps forms and <base> on our site", () => {
    expect(directive(prod, "frame-ancestors")).toEqual(["'none'"]);
    expect(directive(prod, "object-src")).toEqual(["'none'"]);
    expect(directive(prod, "form-action")).toEqual(["'self'"]);
    expect(directive(prod, "base-uri")).toEqual(["'self'"]);
  });
  it("talks only to our origin and Supabase (https + wss in production)", () => {
    expect(directive(prod, "connect-src")).toEqual([
      "'self'",
      "https://xyz.supabase.co",
      "wss://xyz.supabase.co",
    ]);
    expect(directive(dev, "connect-src")).toEqual([
      "'self'",
      "http://127.0.0.1:54321",
      "ws://127.0.0.1:54321",
    ]);
  });
  it("upgrades insecure requests in production only", () => {
    expect(prod).toContain("upgrade-insecure-requests");
    expect(dev).not.toContain("upgrade-insecure-requests");
  });
  it("makes a fresh 128-bit nonce each time", () => {
    const a = createNonce();
    const b = createNonce();
    expect(a).not.toBe(b);
    expect(atob(a)).toHaveLength(16);
  });
});
