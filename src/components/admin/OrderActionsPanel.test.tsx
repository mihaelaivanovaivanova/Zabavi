import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OrderActionsPanel } from "@/components/admin/OrderActionsPanel";

const refreshMock = vi.fn();
const pushMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: refreshMock, push: pushMock }),
}));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  refreshMock.mockReset();
  pushMock.mockReset();
});

describe("OrderActionsPanel", () => {
  it("only offers the order's own allowed next statuses", () => {
    render(<OrderActionsPanel orderId="order-1" allowedStatuses={["paid", "cancelled"]} carrierLabel="Speedy" />);

    expect(screen.getByRole("option", { name: "Платена" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Отказана" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Доставена" })).not.toBeInTheDocument();
  });

  it("submits the chosen status and note, then refreshes", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: {} }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    render(<OrderActionsPanel orderId="order-1" allowedStatuses={["paid"]} carrierLabel="Speedy" />);

    fireEvent.change(screen.getByRole("combobox"), { target: { value: "paid" } });
    fireEvent.change(screen.getByLabelText("Бележка (незадължително)"), { target: { value: "Платено в брой" } });
    fireEvent.click(screen.getByRole("button", { name: "Промени статуса" }));

    await waitFor(() => expect(refreshMock).toHaveBeenCalled());

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/admin/orders/order-1/status",
      expect.objectContaining({ method: "POST" }),
    );
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body).toEqual({ status: "paid", note: "Платено в брой" });
  });

  it("shows the carrier and tracking number (or a dash) in a single shipment section", () => {
    render(<OrderActionsPanel orderId="order-1" allowedStatuses={[]} carrierLabel="Speedy" trackingNumber="TRACK-1" />);

    expect(screen.getByText("Speedy")).toBeInTheDocument();
    expect(screen.getByText("TRACK-1")).toBeInTheDocument();
  });

  it("shows the shipment status badge when one is given", () => {
    render(<OrderActionsPanel orderId="order-1" allowedStatuses={[]} carrierLabel="Speedy" trackingNumber="TRACK-1" shipmentStatus="accepted" />);

    expect(screen.getByText("Приета от куриера")).toBeInTheDocument();
  });

  it("shows the carrier tracking history when there are events", () => {
    render(
      <OrderActionsPanel
        orderId="order-1"
        allowedStatuses={[]}
        carrierLabel="Speedy"
        trackingNumber="TRACK-1"
        shipmentEvents={[{ event: "Приета от куриера", occurredAt: "2026-11-27T09:40:31.000Z" }]}
      />,
    );

    expect(screen.getByText(/Приета от куриера/)).toBeInTheDocument();
  });

  it("offers 'Създай пратка' instead of label/cancel when there is no tracking number", () => {
    render(<OrderActionsPanel orderId="order-1" allowedStatuses={[]} carrierLabel="Speedy" />);
    expect(screen.queryByRole("button", { name: "Анулирай пратката" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Изтегли етикет" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Създай пратка" })).toBeInTheDocument();
  });

  it("creates the shipment and refreshes on success", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: {} }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    render(<OrderActionsPanel orderId="order-1" allowedStatuses={[]} carrierLabel="Speedy" />);
    fireEvent.click(screen.getByRole("button", { name: "Създай пратка" }));

    await waitFor(() => expect(refreshMock).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/admin/orders/order-1/shipment/create",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("shows the real error when creating the shipment fails", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: "Speedy credentials are not configured." }), { status: 502 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    render(<OrderActionsPanel orderId="order-1" allowedStatuses={[]} carrierLabel="Speedy" />);
    fireEvent.click(screen.getByRole("button", { name: "Създай пратка" }));

    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Speedy credentials are not configured."));
    expect(refreshMock).not.toHaveBeenCalled();
  });

  it("cancels the shipment after confirmation", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: {} }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    render(<OrderActionsPanel orderId="order-1" allowedStatuses={[]} carrierLabel="Speedy" trackingNumber="TRACK-1" />);
    fireEvent.click(screen.getByRole("button", { name: "Анулирай пратката" }));

    await waitFor(() => expect(refreshMock).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/admin/orders/order-1/shipment/cancel",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("does not delete without confirmation", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(false);
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    render(<OrderActionsPanel orderId="order-1" allowedStatuses={[]} carrierLabel="Speedy" />);
    fireEvent.click(screen.getByRole("button", { name: "Изтрий поръчката" }));

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("offers to reverse an authorized/paid iCard payment before order processing starts", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: {} }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    render(
      <OrderActionsPanel
        orderId="order-1"
        allowedStatuses={[]}
        carrierLabel="Speedy"
        paymentMethod="card_icard"
        paymentStatus="paid"
        orderStatus="paid"
        totalEur={25.5}
        gatewayTransactionReference="trn-1"
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Сторнирай плащането" }));

    await waitFor(() => expect(refreshMock).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/admin/orders/order-1/payment/reverse",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("offers to refund a paid iCard payment up to the remaining amount", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: {} }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    render(
      <OrderActionsPanel
        orderId="order-1"
        allowedStatuses={[]}
        carrierLabel="Speedy"
        paymentMethod="card_icard"
        paymentStatus="paid"
        orderStatus="delivered"
        totalEur={25.5}
        refundedAmountEur={5.5}
        gatewayTransactionReference="trn-1"
      />,
    );

    expect(screen.getByLabelText("Сума за възстановяване (до 20.00 €)")).toHaveValue(20);
    fireEvent.click(screen.getByRole("button", { name: "Възстанови плащане" }));

    await waitFor(() => expect(refreshMock).toHaveBeenCalled());
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/admin/orders/order-1/payment/refund");
    expect(JSON.parse(init.body)).toEqual({ amountEur: 20 });
  });

  it("hides the payment section for a cash-on-delivery order", () => {
    render(
      <OrderActionsPanel
        orderId="order-1"
        allowedStatuses={[]}
        carrierLabel="Speedy"
        paymentMethod="cash_on_delivery"
        paymentStatus="pending"
        orderStatus="confirmed"
        totalEur={25.5}
      />,
    );

    expect(screen.queryByText("Плащане с iCard")).not.toBeInTheDocument();
  });

  it("deletes the order and navigates back to the admin list after confirmation", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: { deleted: true } }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    render(<OrderActionsPanel orderId="order-1" allowedStatuses={[]} carrierLabel="Speedy" />);
    fireEvent.click(screen.getByRole("button", { name: "Изтрий поръчката" }));

    await waitFor(() => expect(pushMock).toHaveBeenCalledWith("/admin"));
    expect(fetchMock).toHaveBeenCalledWith("/api/admin/orders/order-1", expect.objectContaining({ method: "DELETE" }));
  });
});
