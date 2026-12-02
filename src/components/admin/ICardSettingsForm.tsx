"use client";

import { useState } from "react";
import type { ICardEnvironment, ICardEnvironmentSettingsPublic } from "@/domain/settings/types";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { InputField, SelectField, TextareaField } from "@/components/ui/Field";

type SaveState = { status: "idle" } | { status: "saving" } | { status: "saved" } | { status: "error"; message: string };

const ENVIRONMENT_LABELS: Record<ICardEnvironment, string> = { sandbox: "Sandbox", production: "Production" };

const textFields: { key: keyof TextFieldValues; label: string; type?: string }[] = [
  { key: "mid", label: "MID (15 символа)" },
  { key: "midName", label: "Име на търговеца" },
  { key: "originator", label: "Originator" },
  { key: "keyIndex", label: "Key Index" },
  { key: "keyIndexResp", label: "Response Key Index" },
  { key: "currencyNumeric", label: "Код на валута (ISO 4217)" },
  { key: "baseUrl", label: "IPG API URL", type: "url" },
  { key: "modalJsUrl", label: "Modal JavaScript URL", type: "url" },
  { key: "walletJsUrl", label: "Apple/Google Pay SDK URL", type: "url" },
  { key: "webhookUrl", label: "Callback URL", type: "url" },
  { key: "appleMerchantId", label: "Apple Merchant ID" },
  { key: "appleMerchantDomain", label: "Apple Verified Domain" },
  { key: "googleMerchantId", label: "Google Merchant ID" },
];

interface TextFieldValues {
  mid: string;
  midName: string;
  originator: string;
  keyIndex: string;
  keyIndexResp: string;
  currencyNumeric: string;
  baseUrl: string;
  modalJsUrl: string;
  walletJsUrl: string;
  webhookUrl: string;
  appleMerchantId: string;
  appleMerchantDomain: string;
  googleMerchantId: string;
}

function EnvironmentCard({
  profile,
  onChanged,
}: {
  profile: ICardEnvironmentSettingsPublic;
  onChanged: (profiles: ICardEnvironmentSettingsPublic[]) => void;
}) {
  const [enabled, setEnabled] = useState(profile.enabled);
  const [values, setValues] = useState<TextFieldValues>({
    mid: profile.mid,
    midName: profile.midName,
    originator: profile.originator,
    keyIndex: profile.keyIndex,
    keyIndexResp: profile.keyIndexResp,
    currencyNumeric: profile.currencyNumeric,
    baseUrl: profile.baseUrl,
    modalJsUrl: profile.modalJsUrl,
    walletJsUrl: profile.walletJsUrl,
    webhookUrl: profile.webhookUrl,
    appleMerchantId: profile.appleMerchantId,
    appleMerchantDomain: profile.appleMerchantDomain,
    googleMerchantId: profile.googleMerchantId,
  });
  const [callbackIps, setCallbackIps] = useState(profile.callbackIps.join("\n"));
  const [googleEnvironment, setGoogleEnvironment] = useState(profile.googleEnvironment);
  const [privateKey, setPrivateKey] = useState("");
  const [icardPublicKey, setIcardPublicKey] = useState("");
  const [privateKeyConfigured, setPrivateKeyConfigured] = useState(profile.privateKeyConfigured);
  const [icardPublicKeyConfigured, setIcardPublicKeyConfigured] = useState(profile.icardPublicKeyConfigured);
  const [saveState, setSaveState] = useState<SaveState>({ status: "idle" });
  const [activating, setActivating] = useState(false);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setSaveState({ status: "saving" });

    const response = await fetch(`/api/admin/settings/icard/${profile.environment}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        enabled,
        ...values,
        ipgVersion: profile.ipgVersion,
        callbackIps: callbackIps
          .split(/[\n,]/)
          .map((value) => value.trim())
          .filter(Boolean),
        applePayEnabled: profile.applePayEnabled,
        googlePayEnabled: profile.googlePayEnabled,
        googleEnvironment,
        ...(privateKey ? { privateKey } : {}),
        ...(icardPublicKey ? { icardPublicKey } : {}),
      }),
    });
    const data = await response.json();

    if (!response.ok) {
      setSaveState({ status: "error", message: data.error ?? "Записът се провали." });
      return;
    }

    setPrivateKey("");
    setIcardPublicKey("");
    const saved = (data.data as ICardEnvironmentSettingsPublic[]).find((item) => item.environment === profile.environment);
    if (saved) {
      setPrivateKeyConfigured(saved.privateKeyConfigured);
      setIcardPublicKeyConfigured(saved.icardPublicKeyConfigured);
    }
    setSaveState({ status: "saved" });
    onChanged(data.data as ICardEnvironmentSettingsPublic[]);
  }

  async function handleActivate() {
    setActivating(true);
    try {
      const response = await fetch(`/api/admin/settings/icard/${profile.environment}/activate`, { method: "POST" });
      const data = await response.json();
      if (response.ok) {
        onChanged(data.data as ICardEnvironmentSettingsPublic[]);
      }
    } finally {
      setActivating(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6 rounded-2xl border border-lavender-200 bg-paper-50 p-6">
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-semibold text-ink-900">iCard {ENVIRONMENT_LABELS[profile.environment]}</h3>
        {profile.isActive ? (
          <Badge tone="success">Активна</Badge>
        ) : (
          <Button type="button" variant="secondary" onClick={() => void handleActivate()} disabled={activating}>
            {activating ? "Активиране…" : "Направи активна"}
          </Button>
        )}
      </div>

      <label className="flex items-center gap-2 text-sm text-ink-700">
        <input
          type="checkbox"
          checked={enabled}
          onChange={(event) => setEnabled(event.target.checked)}
          className="h-4 w-4 accent-burgundy-700"
        />
        Активирай плащания с iCard
      </label>

      <div className="grid gap-4 sm:grid-cols-2">
        {textFields.map(({ key, label, type }) => (
          <InputField
            key={key}
            label={label}
            type={type ?? "text"}
            value={values[key]}
            onChange={(event) => setValues({ ...values, [key]: event.target.value })}
          />
        ))}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <TextareaField
          label="Разрешени IP адреси за callback (по един на ред)"
          value={callbackIps}
          onChange={(event) => setCallbackIps(event.target.value)}
        />
        <TextareaField
          label="Частен RSA ключ (PEM)"
          value={privateKey}
          onChange={(event) => setPrivateKey(event.target.value)}
          placeholder={privateKeyConfigured ? "Зададен — остави празно, за да запазиш текущия" : "Постави ключа"}
        />
        <TextareaField
          label="Публичен ключ на iCard (PEM)"
          value={icardPublicKey}
          onChange={(event) => setIcardPublicKey(event.target.value)}
          placeholder={icardPublicKeyConfigured ? "Зададен — остави празно, за да запазиш текущия" : "Постави ключа"}
        />
        <SelectField
          label="Google Pay среда"
          value={googleEnvironment}
          onChange={(event) => setGoogleEnvironment(event.target.value as "TEST" | "PRODUCTION")}
          options={[
            { value: "TEST", label: "TEST" },
            { value: "PRODUCTION", label: "PRODUCTION" },
          ]}
        />
      </div>

      <p className="rounded-lg bg-lavender-100 px-4 py-3 text-sm text-ink-700">
        Apple Pay и Google Pay се управляват от iCard и се показват вътре в платежния modal, когато са активни за MID-а.
      </p>

      {saveState.status === "error" ? (
        <p role="alert" className="text-sm text-burgundy-600">
          {saveState.message}
        </p>
      ) : null}
      {saveState.status === "saved" ? <p className="text-sm text-sage-700">Запазено.</p> : null}

      <Button type="submit" disabled={saveState.status === "saving"}>
        {saveState.status === "saving" ? "Запазване…" : `Запази ${ENVIRONMENT_LABELS[profile.environment].toLowerCase()}`}
      </Button>
    </form>
  );
}

export function ICardSettingsForm({ initial }: { initial: ICardEnvironmentSettingsPublic[] }) {
  const [profiles, setProfiles] = useState(initial);

  return (
    <div className="space-y-6">
      <p className="rounded-lg bg-lavender-100 px-4 py-3 text-sm text-ink-700">
        Частните/публичните ключове се криптират в базата данни и никога не се връщат към браузъра. Остави полетата за
        ключове празни, за да запазиш текущите стойности.
      </p>
      {profiles.map((profile) => (
        <EnvironmentCard
          key={`${profile.environment}-${profile.isActive}-${profile.mid}-${profile.privateKeyConfigured}`}
          profile={profile}
          onChanged={setProfiles}
        />
      ))}
    </div>
  );
}
