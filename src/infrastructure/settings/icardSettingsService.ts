import type { ICardEnvironment, ICardEnvironmentSettings, ICardEnvironmentSettingsPublic } from "@/domain/settings/types";
import { settingsRepository } from "@/infrastructure/settings/settingsRepository";
import { decryptSecret, encryptSecret, isSecretConfigured } from "@/infrastructure/settings/encryption";
import { siteConfig } from "@/config/site";

interface StoredEnvPayload {
  enabled?: boolean;
  mid?: string;
  midName?: string;
  originator?: string;
  keyIndex?: string;
  keyIndexResp?: string;
  ipgVersion?: string;
  currencyNumeric?: string;
  baseUrl?: string;
  modalJsUrl?: string;
  walletJsUrl?: string;
  webhookUrl?: string;
  callbackIps?: string[];
  applePayEnabled?: boolean;
  googlePayEnabled?: boolean;
  appleMerchantId?: string;
  appleMerchantDomain?: string;
  googleMerchantId?: string;
  googleEnvironment?: "TEST" | "PRODUCTION";
  privateKey?: string | null;
  icardPublicKey?: string | null;
}

interface StoredPayload {
  activeEnvironment?: ICardEnvironment;
  sandbox?: StoredEnvPayload;
  production?: StoredEnvPayload;
}

const ENVIRONMENTS: ICardEnvironment[] = ["sandbox", "production"];

function defaultWebhookUrl(): string {
  return new URL("/api/webhooks/icard", siteConfig.brand.url).toString();
}

/**
 * Env vars remain the fallback for local/demo use without a database (see
 * `.env.example`) — a saved admin setting always wins once present, same
 * precedence as every other settings service here.
 */
function envDefaultsFor(environment: ICardEnvironment) {
  const prefix = environment === "production" ? "ICARD_PRODUCTION" : "ICARD_SANDBOX";
  const isProduction = environment === "production";
  const baseUrl = isProduction ? "https://ipg.icard.com/" : "https://dev-ipg.icards.eu/sandbox/";

  return {
    enabled: true,
    mid: process.env[`${prefix}_MID`] ?? "",
    midName: process.env[`${prefix}_MID_NAME`] || siteConfig.brand.wordmark,
    originator: process.env[`${prefix}_ORIGINATOR`] ?? "",
    keyIndex: process.env[`${prefix}_KEY_INDEX`] ?? "",
    keyIndexResp: process.env[`${prefix}_KEY_INDEX_RESP`] ?? "",
    ipgVersion: process.env[`${prefix}_IPG_VERSION`] || "4.5",
    currencyNumeric: process.env[`${prefix}_CURRENCY_NUMERIC`] || "978",
    baseUrl: process.env[`${prefix}_BASE_URL`] || baseUrl,
    modalJsUrl: process.env[`${prefix}_MODAL_JS_URL`] || `${baseUrl}js/payment-modal.js`,
    walletJsUrl: process.env[`${prefix}_WALLET_JS_URL`] || `${baseUrl}js/icard-g-a-pay.min.js`,
    webhookUrl: process.env[`${prefix}_WEBHOOK_URL`] || defaultWebhookUrl(),
    callbackIps: (process.env[`${prefix}_CALLBACK_IPS`] ?? "")
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean),
    applePayEnabled: process.env[`${prefix}_APPLE_PAY_ENABLED`] === "true",
    googlePayEnabled: process.env[`${prefix}_GOOGLE_PAY_ENABLED`] === "true",
    appleMerchantId: process.env[`${prefix}_APPLE_MERCHANT_ID`] ?? "",
    appleMerchantDomain: process.env[`${prefix}_APPLE_MERCHANT_DOMAIN`] ?? "",
    googleMerchantId: process.env[`${prefix}_GOOGLE_MERCHANT_ID`] ?? "",
    googleEnvironment: (process.env[`${prefix}_GOOGLE_ENVIRONMENT`] as "TEST" | "PRODUCTION") || "TEST",
    privateKey: process.env[`${prefix}_PRIVATE_KEY`] ?? "",
    icardPublicKey: process.env[`${prefix}_PUBLIC_KEY`] ?? "",
  };
}

async function loadStored(): Promise<StoredPayload | null> {
  return (await settingsRepository.get("icard")) as StoredPayload | null;
}

export async function getActiveICardEnvironment(): Promise<ICardEnvironment> {
  const stored = await loadStored();
  return stored?.activeEnvironment ?? ((process.env.ICARD_ACTIVE_ENVIRONMENT as ICardEnvironment) || "sandbox");
}

/** Full settings for server-side use (e.g. signing requests) — includes plaintext secrets. */
export async function getICardSettings(environment?: ICardEnvironment): Promise<ICardEnvironmentSettings> {
  const resolvedEnvironment = environment ?? (await getActiveICardEnvironment());
  const stored = await loadStored();
  const storedEnv = stored?.[resolvedEnvironment];
  const envs = envDefaultsFor(resolvedEnvironment);
  const storedPrivateKey = storedEnv?.privateKey ? decryptSecret(storedEnv.privateKey) : null;
  const storedPublicKey = storedEnv?.icardPublicKey ? decryptSecret(storedEnv.icardPublicKey) : null;

  return {
    environment: resolvedEnvironment,
    enabled: storedEnv?.enabled ?? envs.enabled,
    mid: storedEnv?.mid || envs.mid,
    midName: storedEnv?.midName || envs.midName,
    originator: storedEnv?.originator || envs.originator,
    keyIndex: storedEnv?.keyIndex || envs.keyIndex,
    keyIndexResp: storedEnv?.keyIndexResp || envs.keyIndexResp,
    ipgVersion: storedEnv?.ipgVersion || envs.ipgVersion,
    currencyNumeric: storedEnv?.currencyNumeric || envs.currencyNumeric,
    baseUrl: storedEnv?.baseUrl || envs.baseUrl,
    modalJsUrl: storedEnv?.modalJsUrl || envs.modalJsUrl,
    walletJsUrl: storedEnv?.walletJsUrl || envs.walletJsUrl,
    webhookUrl: storedEnv?.webhookUrl || envs.webhookUrl,
    callbackIps: storedEnv?.callbackIps?.length ? storedEnv.callbackIps : envs.callbackIps,
    applePayEnabled: storedEnv?.applePayEnabled ?? envs.applePayEnabled,
    googlePayEnabled: storedEnv?.googlePayEnabled ?? envs.googlePayEnabled,
    appleMerchantId: storedEnv?.appleMerchantId || envs.appleMerchantId,
    appleMerchantDomain: storedEnv?.appleMerchantDomain || envs.appleMerchantDomain,
    googleMerchantId: storedEnv?.googleMerchantId || envs.googleMerchantId,
    googleEnvironment: storedEnv?.googleEnvironment || envs.googleEnvironment,
    privateKey: storedPrivateKey || envs.privateKey,
    icardPublicKey: storedPublicKey || envs.icardPublicKey,
  };
}

export async function isICardConfigured(environment?: ICardEnvironment): Promise<boolean> {
  const settings = await getICardSettings(environment);
  return Boolean(
    settings.enabled &&
      settings.mid &&
      settings.originator &&
      settings.keyIndex &&
      settings.keyIndexResp &&
      settings.privateKey &&
      settings.icardPublicKey &&
      settings.baseUrl &&
      settings.webhookUrl,
  );
}

async function toPublic(environment: ICardEnvironment): Promise<ICardEnvironmentSettingsPublic> {
  const stored = await loadStored();
  const storedEnv = stored?.[environment];
  const envs = envDefaultsFor(environment);
  const activeEnvironment = await getActiveICardEnvironment();

  return {
    environment,
    isActive: activeEnvironment === environment,
    enabled: storedEnv?.enabled ?? envs.enabled,
    mid: storedEnv?.mid || envs.mid,
    midName: storedEnv?.midName || envs.midName,
    originator: storedEnv?.originator || envs.originator,
    keyIndex: storedEnv?.keyIndex || envs.keyIndex,
    keyIndexResp: storedEnv?.keyIndexResp || envs.keyIndexResp,
    ipgVersion: storedEnv?.ipgVersion || envs.ipgVersion,
    currencyNumeric: storedEnv?.currencyNumeric || envs.currencyNumeric,
    baseUrl: storedEnv?.baseUrl || envs.baseUrl,
    modalJsUrl: storedEnv?.modalJsUrl || envs.modalJsUrl,
    walletJsUrl: storedEnv?.walletJsUrl || envs.walletJsUrl,
    webhookUrl: storedEnv?.webhookUrl || envs.webhookUrl,
    callbackIps: storedEnv?.callbackIps?.length ? storedEnv.callbackIps : envs.callbackIps,
    applePayEnabled: storedEnv?.applePayEnabled ?? envs.applePayEnabled,
    googlePayEnabled: storedEnv?.googlePayEnabled ?? envs.googlePayEnabled,
    appleMerchantId: storedEnv?.appleMerchantId || envs.appleMerchantId,
    appleMerchantDomain: storedEnv?.appleMerchantDomain || envs.appleMerchantDomain,
    googleMerchantId: storedEnv?.googleMerchantId || envs.googleMerchantId,
    googleEnvironment: storedEnv?.googleEnvironment || envs.googleEnvironment,
    privateKeyConfigured: isSecretConfigured(storedEnv?.privateKey) || Boolean(envs.privateKey),
    icardPublicKeyConfigured: isSecretConfigured(storedEnv?.icardPublicKey) || Boolean(envs.icardPublicKey),
  };
}

export async function getICardProfilesForAdmin(): Promise<ICardEnvironmentSettingsPublic[]> {
  return Promise.all(ENVIRONMENTS.map((environment) => toPublic(environment)));
}

export interface ICardEnvironmentSettingsUpdate {
  enabled: boolean;
  mid: string;
  midName: string;
  originator: string;
  keyIndex: string;
  keyIndexResp: string;
  ipgVersion: string;
  currencyNumeric: string;
  baseUrl: string;
  modalJsUrl: string;
  walletJsUrl: string;
  webhookUrl: string;
  callbackIps: string[];
  applePayEnabled: boolean;
  googlePayEnabled: boolean;
  appleMerchantId: string;
  appleMerchantDomain: string;
  googleMerchantId: string;
  googleEnvironment: "TEST" | "PRODUCTION";
  /** `undefined`/`""` keeps the currently stored key — mirrors the admin UI's "leave blank to keep current value". */
  privateKey?: string;
  icardPublicKey?: string;
}

function normalizeCallbackIps(ips: string[]): string[] {
  return Array.from(new Set(ips.map((ip) => ip.trim()).filter(Boolean)));
}

export async function saveICardEnvironmentSettings(
  environment: ICardEnvironment,
  update: ICardEnvironmentSettingsUpdate,
): Promise<void> {
  const stored = await loadStored();
  const storedEnv = stored?.[environment];

  const payload: StoredEnvPayload = {
    enabled: update.enabled,
    mid: update.mid,
    midName: update.midName,
    originator: update.originator,
    keyIndex: update.keyIndex,
    keyIndexResp: update.keyIndexResp,
    ipgVersion: update.ipgVersion,
    currencyNumeric: update.currencyNumeric,
    baseUrl: update.baseUrl,
    modalJsUrl: update.modalJsUrl,
    walletJsUrl: update.walletJsUrl,
    webhookUrl: update.webhookUrl,
    callbackIps: normalizeCallbackIps(update.callbackIps),
    applePayEnabled: update.applePayEnabled,
    googlePayEnabled: update.googlePayEnabled,
    appleMerchantId: update.appleMerchantId,
    appleMerchantDomain: update.appleMerchantDomain,
    googleMerchantId: update.googleMerchantId,
    googleEnvironment: update.googleEnvironment,
    privateKey: update.privateKey ? encryptSecret(update.privateKey) : (storedEnv?.privateKey ?? null),
    icardPublicKey: update.icardPublicKey ? encryptSecret(update.icardPublicKey) : (storedEnv?.icardPublicKey ?? null),
  };

  const nextStored: StoredPayload = { ...stored, [environment]: payload };
  await settingsRepository.save("icard", nextStored as Record<string, unknown>);
}

export async function activateICardEnvironment(environment: ICardEnvironment): Promise<void> {
  const stored = await loadStored();
  const nextStored: StoredPayload = { ...stored, activeEnvironment: environment };
  await settingsRepository.save("icard", nextStored as Record<string, unknown>);
}
