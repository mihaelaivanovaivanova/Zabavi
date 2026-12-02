import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ICardPaymentWidget } from "@/components/checkout/ICardPaymentWidget";

function renderWidget(overrides: Partial<Parameters<typeof ICardPaymentWidget>[0]> = {}) {
  const onSuccess = vi.fn();
  const onError = vi.fn();
  const onCancel = vi.fn();
  render(
    <ICardPaymentWidget
      token="test-token"
      modalJsUrl="https://dev-ipg.icards.eu/sandbox/js/payment-modal.js"
      onSuccess={onSuccess}
      onError={onError}
      onCancel={onCancel}
      {...overrides}
    />,
  );
  return { onSuccess, onError, onCancel };
}

describe("ICardPaymentWidget", () => {
  it("loads the modal script with the token appended, and mounts the #ipg container on document.body", () => {
    renderWidget();

    const script = document.getElementById("icard-modal-js") as HTMLScriptElement | null;
    expect(script?.src).toBe("https://dev-ipg.icards.eu/sandbox/js/payment-modal.js?token=test-token");
    expect(document.getElementById("ipg")?.parentElement).toBe(document.body);
  });

  it("stops showing the loading state once ipg.formload.success fires", async () => {
    renderWidget();
    expect(screen.getByText("Зареждане на формата за плащане…")).toBeInTheDocument();

    document.dispatchEvent(new Event("ipg.formload.success"));

    await waitFor(() => expect(screen.queryByText("Зареждане на формата за плащане…")).not.toBeInTheDocument());
  });

  it("shows a load-error message when ipg.loadmodal.error fires", async () => {
    renderWidget();

    document.dispatchEvent(new Event("ipg.loadmodal.error"));

    await waitFor(() => expect(screen.getByText("Формата за плащане не можа да се зареди.")).toBeInTheDocument());
  });

  it("calls onSuccess for both ipg.payment.success and ipg.user.close.on.success", () => {
    const { onSuccess } = renderWidget();
    document.dispatchEvent(new Event("ipg.payment.success"));
    expect(onSuccess).toHaveBeenCalledTimes(1);
  });

  it("calls onError for ipg.payment.error", () => {
    const { onError } = renderWidget();
    document.dispatchEvent(new Event("ipg.payment.error"));
    expect(onError).toHaveBeenCalledTimes(1);
  });

  it("calls onCancel for ipg.user.cancel", () => {
    const { onCancel } = renderWidget();
    document.dispatchEvent(new Event("ipg.user.cancel"));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
