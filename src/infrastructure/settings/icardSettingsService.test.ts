import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const REQUIRED_ENV = {
  SETTINGS_ENCRYPTION_KEY: "test-encryption-key",
  ICARD_SANDBOX_ORIGINATOR: "33",
  ICARD_SANDBOX_MID: "000000000000123",
  ICARD_SANDBOX_MID_NAME: "ЗАБАВЍ (env)",
  ICARD_SANDBOX_KEY_INDEX: "1",
  ICARD_SANDBOX_KEY_INDEX_RESP: "2",
  ICARD_SANDBOX_PRIVATE_KEY: "env-private-key",
  ICARD_SANDBOX_PUBLIC_KEY: "env-public-key",
};

beforeEach(() => {
  for (const [key, value] of Object.entries(REQUIRED_ENV)) {
    vi.stubEnv(key, value);
  }
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("icardSettingsService", () => {
  it("falls back to env vars when nothing has been saved yet, defaulting to the sandbox environment", async () => {
    const { getICardSettings, isICardConfigured, getICardProfilesForAdmin, getActiveICardEnvironment } = await import(
      "@/infrastructure/settings/icardSettingsService"
    );

    expect(await getActiveICardEnvironment()).toBe("sandbox");
    expect(await isICardConfigured()).toBe(true);

    const settings = await getICardSettings();
    expect(settings).toMatchObject({
      environment: "sandbox",
      mid: "000000000000123",
      midName: "ЗАБАВЍ (env)",
      ipgVersion: "4.5",
      currencyNumeric: "978",
      baseUrl: "https://dev-ipg.icards.eu/sandbox/",
      modalJsUrl: "https://dev-ipg.icards.eu/sandbox/js/payment-modal.js",
    });

    const [sandbox, production] = await getICardProfilesForAdmin();
    expect(sandbox.isActive).toBe(true);
    expect(sandbox.privateKeyConfigured).toBe(true);
    expect(sandbox).not.toHaveProperty("privateKey");
    expect(production.isActive).toBe(false);
    expect(production.baseUrl).toBe("https://ipg.icard.com/");
  });

  it("saves one environment's settings and prefers them over env vars afterwards, without touching the other environment", async () => {
    const { saveICardEnvironmentSettings, getICardSettings, getICardProfilesForAdmin } = await import(
      "@/infrastructure/settings/icardSettingsService"
    );

    await saveICardEnvironmentSettings("sandbox", {
      enabled: true,
      mid: "000000000000999",
      midName: "ЗАБАВЍ (admin)",
      originator: "99",
      keyIndex: "1",
      keyIndexResp: "2",
      ipgVersion: "4.5",
      currencyNumeric: "978",
      baseUrl: "https://dev-ipg.icards.eu/sandbox/",
      modalJsUrl: "https://dev-ipg.icards.eu/sandbox/js/payment-modal.js",
      walletJsUrl: "https://dev-ipg.icards.eu/sandbox/js/icard-g-a-pay.min.js",
      webhookUrl: "https://zabavi.bg/api/webhooks/icard",
      callbackIps: ["1.2.3.4", "1.2.3.4", " "],
      applePayEnabled: false,
      googlePayEnabled: false,
      appleMerchantId: "",
      appleMerchantDomain: "",
      googleMerchantId: "",
      googleEnvironment: "TEST",
      privateKey: "saved-private-key",
      icardPublicKey: "saved-public-key",
    });

    const settings = await getICardSettings("sandbox");
    expect(settings.mid).toBe("000000000000999");
    expect(settings.midName).toBe("ЗАБАВЍ (admin)");
    expect(settings.privateKey).toBe("saved-private-key");
    expect(settings.callbackIps).toEqual(["1.2.3.4"]);

    const [sandbox, production] = await getICardProfilesForAdmin();
    expect(sandbox.mid).toBe("000000000000999");
    expect(sandbox.privateKeyConfigured).toBe(true);
    expect(production.mid).toBe("");
  });

  it("keeps the previously stored secret when the update omits it", async () => {
    const { saveICardEnvironmentSettings, getICardSettings } = await import(
      "@/infrastructure/settings/icardSettingsService"
    );

    const base = {
      enabled: true,
      mid: "000000000000999",
      originator: "99",
      keyIndex: "1",
      keyIndexResp: "2",
      ipgVersion: "4.5",
      currencyNumeric: "978",
      baseUrl: "https://dev-ipg.icards.eu/sandbox/",
      modalJsUrl: "https://dev-ipg.icards.eu/sandbox/js/payment-modal.js",
      walletJsUrl: "https://dev-ipg.icards.eu/sandbox/js/icard-g-a-pay.min.js",
      webhookUrl: "https://zabavi.bg/api/webhooks/icard",
      callbackIps: [],
      applePayEnabled: false,
      googlePayEnabled: false,
      appleMerchantId: "",
      appleMerchantDomain: "",
      googleMerchantId: "",
      googleEnvironment: "TEST" as const,
    };

    await saveICardEnvironmentSettings("sandbox", {
      ...base,
      midName: "ЗАБАВЍ (admin)",
      privateKey: "first-private-key",
      icardPublicKey: "first-public-key",
    });

    // Re-save without touching the keys (as the admin form does when the fields are left blank).
    await saveICardEnvironmentSettings("sandbox", { ...base, midName: "ЗАБАВЍ (renamed)" });

    const settings = await getICardSettings("sandbox");
    expect(settings.midName).toBe("ЗАБАВЍ (renamed)");
    expect(settings.privateKey).toBe("first-private-key");
  });

  it("is not configured once disabled, even with valid credentials", async () => {
    const { saveICardEnvironmentSettings, isICardConfigured } = await import(
      "@/infrastructure/settings/icardSettingsService"
    );

    await saveICardEnvironmentSettings("production", {
      enabled: false,
      mid: "000000000000999",
      midName: "ЗАБАВЍ",
      originator: "99",
      keyIndex: "1",
      keyIndexResp: "2",
      ipgVersion: "4.5",
      currencyNumeric: "978",
      baseUrl: "https://ipg.icard.com/",
      modalJsUrl: "https://ipg.icard.com/js/payment-modal.js",
      walletJsUrl: "https://ipg.icard.com/js/icard-g-a-pay.min.js",
      webhookUrl: "https://zabavi.bg/api/webhooks/icard",
      callbackIps: [],
      applePayEnabled: false,
      googlePayEnabled: false,
      appleMerchantId: "",
      appleMerchantDomain: "",
      googleMerchantId: "",
      googleEnvironment: "TEST",
      privateKey: "key",
      icardPublicKey: "key",
    });

    expect(await isICardConfigured("production")).toBe(false);
  });

  it("activateICardEnvironment switches which profile is active", async () => {
    const { activateICardEnvironment, getActiveICardEnvironment, getICardProfilesForAdmin } = await import(
      "@/infrastructure/settings/icardSettingsService"
    );

    await activateICardEnvironment("production");

    expect(await getActiveICardEnvironment()).toBe("production");
    const [sandbox, production] = await getICardProfilesForAdmin();
    expect(sandbox.isActive).toBe(false);
    expect(production.isActive).toBe(true);
  });
});
