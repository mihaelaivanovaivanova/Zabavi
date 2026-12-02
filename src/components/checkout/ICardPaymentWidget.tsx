"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Badge } from "@/components/ui/Badge";

const MODAL_SCRIPT_ID = "icard-modal-js";
const MODAL_MOUNT_ID = "ipg";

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
      setIsLoading(false);
      if (error) setLoadError(true);
    };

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
    script.src = `${modalJsUrl}?token=${encodeURIComponent(token)}`;
    script.onerror = () => finishLoad(true);
    document.body.appendChild(script);

    return () => {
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
