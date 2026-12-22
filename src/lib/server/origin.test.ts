import { afterEach, describe, expect, it, vi } from "vitest";
import { configuredOrigin } from "./origin";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("configuredOrigin", () => {
  it("returns null in development when APP_URL is not set", () => {
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("APP_URL", "");
    expect(configuredOrigin()).toBeNull();
  });

  it("normalizes a configured origin and removes trailing slashes", () => {
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("APP_URL", "http://localhost:3100/");
    expect(configuredOrigin()).toBe("http://localhost:3100");
  });

  it("fails with a configuration error in production when APP_URL is missing", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("APP_URL", "");
    expect(() => configuredOrigin()).toThrowError(/Server configuration error/);
  });

  it("rejects malformed APP_URL values", () => {
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("APP_URL", "not a url");
    expect(() => configuredOrigin()).toThrowError(/Server configuration error/);
  });

  it("rejects plain http for a public host in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("APP_URL", "http://vault.example.com");
    expect(() => configuredOrigin()).toThrowError(/Server configuration error/);
  });

  it("accepts https in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("APP_URL", "https://vault.example.com/some/path");
    expect(configuredOrigin()).toBe("https://vault.example.com");
  });

  it("accepts http for loopback in production (local production testing)", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("APP_URL", "http://localhost:3000");
    expect(configuredOrigin()).toBe("http://localhost:3000");
  });
});
