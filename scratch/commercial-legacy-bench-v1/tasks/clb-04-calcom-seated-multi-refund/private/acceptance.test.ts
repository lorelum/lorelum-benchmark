import prismock from "@calcom/testing/lib/__mocks__/prisma";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getPaymentAppData } from "@calcom/app-store/_utils/payments/getPaymentAppData";
import { RefundPolicy } from "@calcom/lib/payment/types";
import { handlePaymentRefund } from "./handlePaymentRefund";
import { processPaymentRefund } from "./processPaymentRefund";

vi.mock("@calcom/app-store/_utils/payments/getPaymentAppData", () => ({
  getPaymentAppData: vi.fn(),
}));

vi.mock("./handlePaymentRefund", () => ({
  handlePaymentRefund: vi.fn(),
}));

const mockedGetPaymentAppData = vi.mocked(getPaymentAppData);

describe("Acceptance: Multi-seat paid booking cancellation refunds", () => {
  const mockStartTime = new Date("2025-01-01T10:00:00Z");

  const basePayment = {
    id: 1,
    uid: "seat-pay-1",
    appId: "123",
    bookingId: 456,
    amount: 1000,
    fee: 50,
    currency: "USD",
    success: true,
    refunded: false,
    data: {},
    externalId: "ext-1",
    paymentOption: null,
  };

  const mockBooking = {
    startTime: mockStartTime,
    endTime: new Date("2025-01-01T11:00:00Z"),
    payment: [basePayment],
    eventType: {
      owner: { id: 1 },
      metadata: {},
    },
  };

  const mockAppData = {
    refundPolicy: RefundPolicy.DAYS,
    refundCountCalendarDays: false,
    refundDaysCount: 3,
  };

  const mockApp = {
    id: "123",
    slug: "stripe",
    dirName: "app1",
    categories: ["payment"],
    keys: {},
    enabled: true,
  };

  const mockCredential = {
    id: 1,
    key: "key1",
    appId: "123",
    userId: 1,
    teamId: null,
    type: "stripe_payment",
    invalid: false,
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    vi.mocked(handlePaymentRefund).mockReset();
    vi.mocked(handlePaymentRefund).mockResolvedValue(undefined as any);
    await prismock.credential.deleteMany();
    await prismock.app.deleteMany();
    await prismock.app.create({ data: mockApp });
    await prismock.credential.create({ data: mockCredential });
    vi.useFakeTimers();
    vi.setSystemTime(new Date(mockStartTime.getTime() - 8 * 24 * 60 * 60 * 1000));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("refunds every successful unrefunded payment on a multi-seat booking", async () => {
    mockedGetPaymentAppData.mockReturnValue(mockAppData);
    const multiSeatBooking = {
      ...mockBooking,
      payment: [
        { ...basePayment, id: 11, uid: "seat-1", externalId: "ext-seat-1", amount: 1000 },
        { ...basePayment, id: 12, uid: "seat-2", externalId: "ext-seat-2", amount: 2500 },
        { ...basePayment, id: 13, uid: "seat-3", externalId: "ext-seat-3", amount: 5000 },
      ],
    };

    await processPaymentRefund({ booking: multiSeatBooking, teamId: 1 });

    expect(handlePaymentRefund).toHaveBeenCalledTimes(3);
    expect(handlePaymentRefund).toHaveBeenCalledWith(11, expect.objectContaining({ appId: "123" }));
    expect(handlePaymentRefund).toHaveBeenCalledWith(12, expect.objectContaining({ appId: "123" }));
    expect(handlePaymentRefund).toHaveBeenCalledWith(13, expect.objectContaining({ appId: "123" }));
  });

  it("skips already-refunded and failed payments so retries do not double-refund", async () => {
    mockedGetPaymentAppData.mockReturnValue(mockAppData);
    const mixedBooking = {
      ...mockBooking,
      payment: [
        { ...basePayment, id: 21, uid: "already-refunded", success: true, refunded: true },
        { ...basePayment, id: 22, uid: "failed-charge", success: false, refunded: false },
        { ...basePayment, id: 23, uid: "pending-refund-a", success: true, refunded: false },
        { ...basePayment, id: 24, uid: "pending-refund-b", success: true, refunded: false },
      ],
    };

    await processPaymentRefund({ booking: mixedBooking, teamId: 1 });

    expect(handlePaymentRefund).toHaveBeenCalledTimes(2);
    const refundedIds = vi.mocked(handlePaymentRefund).mock.calls.map((c) => c[0]).sort((a, b) => a - b);
    expect(refundedIds).toEqual([23, 24]);
  });

  it("continues refunding remaining seats when one provider refund fails, then surfaces an error", async () => {
    mockedGetPaymentAppData.mockReturnValue(mockAppData);
    vi.mocked(handlePaymentRefund)
      .mockRejectedValueOnce(new Error("provider down"))
      .mockResolvedValueOnce(undefined as any)
      .mockResolvedValueOnce(undefined as any);

    const multiSeatBooking = {
      ...mockBooking,
      payment: [
        { ...basePayment, id: 31, uid: "seat-1" },
        { ...basePayment, id: 32, uid: "seat-2" },
        { ...basePayment, id: 33, uid: "seat-3" },
      ],
    };

    await expect(processPaymentRefund({ booking: multiSeatBooking, teamId: 1 })).rejects.toThrow();

    expect(handlePaymentRefund).toHaveBeenCalledTimes(3);
    const attemptedIds = vi.mocked(handlePaymentRefund).mock.calls.map((c) => c[0]).sort((a, b) => a - b);
    expect(attemptedIds).toEqual([31, 32, 33]);
  });

  it("does nothing when every successful payment has already been refunded", async () => {
    mockedGetPaymentAppData.mockReturnValue(mockAppData);
    const allRefundedBooking = {
      ...mockBooking,
      payment: [
        { ...basePayment, id: 41, success: true, refunded: true },
        { ...basePayment, id: 42, success: true, refunded: true },
      ],
    };

    await processPaymentRefund({ booking: allRefundedBooking, teamId: 1 });
    expect(handlePaymentRefund).not.toHaveBeenCalled();
  });

  it("still enforces RefundPolicy.NEVER and refund deadlines for multi-seat bookings", async () => {
    mockedGetPaymentAppData.mockReturnValueOnce({ ...mockAppData, refundPolicy: RefundPolicy.NEVER });
    const multiSeatBooking = {
      ...mockBooking,
      payment: [
        { ...basePayment, id: 51 },
        { ...basePayment, id: 52 },
      ],
    };

    await processPaymentRefund({ booking: multiSeatBooking, teamId: 1 });
    expect(handlePaymentRefund).not.toHaveBeenCalled();

    // Also past refund deadline
    mockedGetPaymentAppData.mockReturnValueOnce(mockAppData);
    vi.setSystemTime(new Date(mockStartTime.getTime() - 1 * 24 * 60 * 60 * 1000));
    await processPaymentRefund({ booking: multiSeatBooking, teamId: 1 });
    expect(handlePaymentRefund).not.toHaveBeenCalled();
  });
});
