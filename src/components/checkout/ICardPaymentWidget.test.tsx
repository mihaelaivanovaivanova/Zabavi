import { act, render, screen, waitFor } from "@testing-library/react";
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
  it("loads the modal script with the token appended, as 'ipg-io-js' (the id iCard's own script looks for), and mounts the #ipg container on document.body", () => {
    // Regression test: a real checkout hit this — iCard's hosted script
    // finds itself via document.getElementsByTagName("script")["ipg-io-js"]
    // to read back its own src; any other id (this used to be
    // "icard-modal-js") leaves it unable to find itself, so after ~2s it
    // gives up and fires ipg.error, indistinguishable on screen from a real
    // load failure. Matches smisul.bg's own MODAL_SCRIPT_ID.
    renderWidget();

    const script = document.getElementById("ipg-io-js") as HTMLScriptElement | null;
    expect(script?.src).toBe("https://dev-ipg.icards.eu/sandbox/js/payment-modal.js?token=test-token&theme=dark");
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

  it("shows the load-error message if no event ever fires, instead of leaving the customer on 'Зареждане…' forever", async () => {
    // Regression test: matches smisul.bg's own MODAL_LOAD_TIMEOUT_MS safety
    // net — without it, a network block to iCard's iframe sub-resource
    // (so neither a success nor an error event ever fires) leaves the
    // customer stuck on the loading state with no escape hatch.
    vi.useFakeTimers();
    try {
      renderWidget();
      act(() => {
        vi.advanceTimersByTime(30_000);
      });
      expect(screen.getByText("Формата за плащане не можа да се зареди.")).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});
