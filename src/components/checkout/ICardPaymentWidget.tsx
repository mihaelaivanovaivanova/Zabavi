"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Badge } from "@/components/ui/Badge";

// Must be exactly "ipg-io-js" — iCard's own hosted script finds itself via
// `document.getElementsByTagName("script")["ipg-io-js"]` (a named-item
// lookup by id) to read back its own `src` and derive the modal iframe's
// URL. Any other id leaves iCard's script unable to find itself; after a
// ~2s poll it gives up and fires `ipg.error` ("Cannot find container"),
// which looks identical to a real load failure. Matches smisul.bg's own
// `MODAL_SCRIPT_ID`.
const MODAL_SCRIPT_ID = "ipg-io-js";
const MODAL_MOUNT_ID = "ipg";
/** Matches smisul.bg's own `MODAL_LOAD_TIMEOUT_MS` — a safety net for the
 * case where the script never fires any success/error event at all (a
 * network block to iCard's iframe sub-resource, say), which would otherwise
 * leave the customer stuck on "Зареждане…" forever with no escape hatch. */
const MODAL_LOAD_TIMEOUT_MS = 30_000;

interface ICardPaymentWidgetProps {
  token: string;
  modalJsUrl: string;
  onSuccess: () => void;
  onError: () => void;
  onCancel: () => void;
}

/**
 * Loads iCard's own hosted modal JS (per the IPG API v4.5 "Modal" flow,
 * ported from smisul.bg's `loadIcardModalScript` + `IcardModal.tsx`) and
 * renders the overlay it paints into `#ipg`. Success/failure/cancel are
 * reported via DOM CustomEvents iCard's script dispatches on `document`,
 * not a page navigation.
 */
export function ICardPaymentWidget({ token, modalJsUrl, onSuccess, onError, onCancel }: ICardPaymentWidgetProps) {
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    let settled = false;

    document.getElementById(MODAL_SCRIPT_ID)?.remove();
    const mount = document.getElementById(MODAL_MOUNT_ID);
    if (mount) mount.innerHTML = "";

    const finishLoad = (error?: boolean) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeout);
      setIsLoading(false);
      if (error) setLoadError(true);
    };

    const timeout = window.setTimeout(() => finishLoad(true), MODAL_LOAD_TIMEOUT_MS);

    const handleLoadSuccess = () => finishLoad();
    const handleLoadError = () => finishLoad(true);
    const handleSuccess = () => onSuccess();
    const handleError = () => onError();
    const handleCancel = () => onCancel();

    document.addEventListener("ipg.formload.success", handleLoadSuccess, { once: true });
    document.addEventListener("ipg.loadmodal.error", handleLoadError, { once: true });
    document.addEventListener("ipg.error", handleLoadError, { once: true });
    document.addEventListener("ipg.payment.success", handleSuccess, { once: true });
    document.addEventListener("ipg.user.close.on.success", handleSuccess, { once: true });
    document.addEventListener("ipg.payment.error", handleError, { once: true });
    document.addEventListener("ipg.user.close.on.error", handleError, { once: true });
    document.addEventListener("ipg.user.cancel", handleCancel, { once: true });

    const script = document.createElement("script");
    script.id = MODAL_SCRIPT_ID;
    script.async = true;
    // "dark" matches smisul.bg's own hardcoded modal theme.
    script.src = `${modalJsUrl}?token=${encodeURIComponent(token)}&theme=dark`;
    script.onerror = () => finishLoad(true);
    document.body.appendChild(script);

    return () => {
      window.clearTimeout(timeout);
      document.getElementById(MODAL_SCRIPT_ID)?.remove();
      document.removeEventListener("ipg.formload.success", handleLoadSuccess);
      document.removeEventListener("ipg.loadmodal.error", handleLoadError);
      document.removeEventListener("ipg.error", handleLoadError);
      document.removeEventListener("ipg.payment.success", handleSuccess);
      document.removeEventListener("ipg.user.close.on.success", handleSuccess);
      document.removeEventListener("ipg.payment.error", handleError);
      document.removeEventListener("ipg.user.close.on.error", handleError);
      document.removeEventListener("ipg.user.cancel", handleCancel);
    };
  }, [token, modalJsUrl, onSuccess, onError, onCancel]);

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <span className="text-sm font-medium text-ink-800">Плащане с карта</span>
        <Badge tone="neutral">iCard</Badge>
      </div>
      {isLoading ? <p className="text-sm text-ink-700">Зареждане на формата за плащане…</p> : null}
      {loadError ? <p className="text-sm text-burgundy-600">Формата за плащане не можа да се зареди.</p> : null}
      {/* Portaled to document.body: a positioned ancestor elsewhere in the
          checkout layout would otherwise clip iCard's full-viewport overlay
          instead of letting it cover the whole page. */}
      {createPortal(<div id={MODAL_MOUNT_ID} style={{ minWidth: 320 }} />, document.body)}
    </div>
  );
}
