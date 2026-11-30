import { describe, it, expect, vi, beforeAll } from "vitest";
import { generateKeyPairSync } from "node:crypto";
import jwt from "jsonwebtoken";

const trusted = generateKeyPairSync("rsa", { modulusLength: 2048 });
const attacker = generateKeyPairSync("rsa", { modulusLength: 2048 });
const KID = "test-kid";

vi.mock("axios", () => ({
  default: {
    get: vi.fn(async () => ({ data: { keys: [{ ...trusted.publicKey.export({ format: "jwk" }), kid: KID }] } })),
  },
}));

const { env } = await import("../src/config/env");
const { verifyCloudflareAccessToken } = await import("../src/lib/cloudflareAccess");

function sign(overrides: Record<string, unknown> = {}, key = trusted.privateKey, kid = KID) {
  return jwt.sign(
    { email: "Centrodeatencion@PlusserviceGT.com", aud: [env.cfAccessAud], iss: env.cfAccessTeamDomain, ...overrides },
    key,
    { algorithm: "RS256", keyid: kid, ...("exp" in overrides ? {} : { expiresIn: "1h" }) }
  );
}

describe("verifyCloudflareAccessToken", () => {
  beforeAll(() => {
    expect(env.cfAccessAud).toBeTruthy();
  });

  it("acepta un token válido y normaliza el correo", async () => {
    expect(await verifyCloudflareAccessToken(sign())).toEqual({ email: "centrodeatencion@plusservicegt.com" });
  });

  it("rechaza token ausente o basura", async () => {
    expect(await verifyCloudflareAccessToken(undefined)).toBeNull();
    expect(await verifyCloudflareAccessToken("no-es-un-jwt")).toBeNull();
  });

  it("rechaza otra audiencia (otra aplicación de Access)", async () => {
    expect(await verifyCloudflareAccessToken(sign({ aud: ["otra-app"] }))).toBeNull();
  });

  it("rechaza otro emisor (otro equipo de Cloudflare)", async () => {
    expect(await verifyCloudflareAccessToken(sign({ iss: "https://otro.cloudflareaccess.com" }))).toBeNull();
  });

  it("rechaza un token firmado con otra llave", async () => {
    expect(await verifyCloudflareAccessToken(sign({}, attacker.privateKey))).toBeNull();
  });

  it("rechaza un token expirado", async () => {
    expect(await verifyCloudflareAccessToken(sign({ exp: Math.floor(Date.now() / 1000) - 60 }))).toBeNull();
  });

  it("rechaza un token sin correo (p. ej. service token)", async () => {
    expect(await verifyCloudflareAccessToken(sign({ email: undefined }))).toBeNull();
  });
});
