/**
 * iCard IPG API v4.5 ("IPG API BM ECommerce" manual) — ported from
 * smisul.bg's `ICardConfiguration`/`ICardConfigurationService`. Two full
 * profiles (sandbox/production) are kept at once; `activeEnvironment`
 * decides which one real traffic uses, switchable from the admin panel
 * without re-entering credentials.
 */
export type ICardEnvironment = "sandbox" | "production";

/** Server-side shape — secrets are plaintext here, never sent to the browser as-is. */
export interface ICardEnvironmentSettings {
  environment: ICardEnvironment;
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
  privateKey: string;
  icardPublicKey: string;
}

/** Admin-facing shape — secrets replaced by a "configured" flag, never the value itself. */
export type ICardEnvironmentSettingsPublic = Omit<ICardEnvironmentSettings, "privateKey" | "icardPublicKey"> & {
  isActive: boolean;
  privateKeyConfigured: boolean;
  icardPublicKeyConfigured: boolean;
};

export interface BoxNowSettings {
  enabled: boolean;
  apiUrl: string;
  clientId: string;
  clientSecret: string;
  originLocationId: string;
  originContactName: string;
  originContactEmail: string;
  originContactNumber: string;
  partnerId: string;
}

export type BoxNowSettingsPublic = Omit<BoxNowSettings, "clientSecret"> & {
  clientSecretConfigured: boolean;
};

/**
 * Speedy Web API credentials plus the account-specific config their real
 * `shipment` endpoint needs (see `speedyApiClient.ts`). `dropoffOfficeId` is
 * the Speedy office this account drops parcels off at (`sender.dropoff`,
 * no courier pickup from a warehouse). `serviceId` defaults to Speedy's
 * commonly used standard courier service id (505), but it is
 * account-specific — verify it in this account's own Speedy profile rather
 * than trusting the default blindly.
 */
export interface SpeedySettings {
  enabled: boolean;
  apiUrl: string;
  username: string;
  password: string;
  dropoffOfficeId: string;
  serviceId: string;
}

export type SpeedySettingsPublic = Omit<SpeedySettings, "password"> & {
  passwordConfigured: boolean;
};
