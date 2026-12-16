import prismaMock from "@calcom/testing/lib/__mocks__/prisma";
import {
  createBookingScenario,
  getBooker,
  getGoogleCalendarCredential,
  getOrganizer,
  getScenarioData,
  mockCalendarToCrashOnCreateEvent,
  TestData,
} from "@calcom/testing/lib/bookingScenario/bookingScenario";
import {
  expectBookingCreatedWebhookToHaveBeenFired,
  expectBookingToBeInDatabase,
} from "@calcom/testing/lib/bookingScenario/expects";
import { getMockRequestDataForBooking } from "@calcom/testing/lib/bookingScenario/getMockRequestDataForBooking";
import { setupAndTeardown } from "@calcom/testing/lib/bookingScenario/setupAndTeardown";
import { test } from "@calcom/testing/lib/fixtures/fixtures";
import { getTranslation } from "@calcom/i18n/server";
import { WEBAPP_URL } from "@calcom/lib/constants";
import { resetTestEmails } from "@calcom/lib/testEmails";
import { distributedTracing } from "@calcom/lib/tracing/factory";
import type { PrismaClient } from "@calcom/prisma";
import { BookingStatus } from "@calcom/prisma/enums";
import type { AdditionalInformation, AppsStatus, CalendarEvent } from "@calcom/types/Calendar";
import type { EventResult } from "@calcom/types/EventManager";
import { describe, expect, it } from "vitest";
import { handleConfirmation } from "../../handleConfirmation";
import { handleAppsStatus } from "../handleAppsStatus";
import { getNewBookingHandler } from "./getNewBookingHandler";

const timeout = 60000;

describe("Acceptance: Booking confirmation email isolation on integration failures", () => {
  setupAndTeardown();

  test(
    "regular booking still sends confirmation emails to both organizer and booker when all calendar integrations crash",
    async ({ emails }) => {
      const handleNewBooking = getNewBookingHandler();
      const booker = getBooker({ email: "booker@example.com", name: "Booker" });
      const organizer = getOrganizer({
        name: "Organizer",
        email: "organizer@example.com",
        id: 101,
        schedules: [TestData.schedules.IstWorkHours],
        credentials: [getGoogleCalendarCredential()],
        selectedCalendars: [TestData.selectedCalendars.google],
        destinationCalendar: {
          integration: "google_calendar",
          externalId: "organizer@google-calendar.com",
        },
      });

      await createBookingScenario(
        getScenarioData({
          webhooks: [
            {
              userId: organizer.id,
              eventTriggers: ["BOOKING_CREATED"],
              subscriberUrl: "http://my-webhook.example.com",
              active: true,
              eventTypeId: 1,
              appId: null,
            },
          ],
          eventTypes: [
            {
              id: 1,
              slotInterval: 30,
              length: 30,
              users: [{ id: 101 }],
            },
          ],
          organizer,
          apps: [TestData.apps["google-calendar"], TestData.apps["daily-video"]],
        })
      );

      mockCalendarToCrashOnCreateEvent("googlecalendar");

      const mockBookingData = getMockRequestDataForBooking({
        data: {
          eventTypeId: 1,
          responses: {
            email: booker.email,
            name: booker.name,
            location: { optionValue: "", value: "New York" },
          },
        },
      });

      const createdBooking = await handleNewBooking({ bookingData: mockBookingData });

      await expectBookingToBeInDatabase({
        uid: createdBooking.uid!,
        eventTypeId: mockBookingData.eventTypeId,
        status: BookingStatus.ACCEPTED,
      });

      const sentEmails = emails.get() ?? [];
      expect(sentEmails.some((e: any) => String(e.to).includes(organizer.email))).toBe(true);
      expect(sentEmails.some((e: any) => String(e.to).includes(booker.email))).toBe(true);

      const organizerEmail = sentEmails.find((e: any) => String(e.to).includes(organizer.email));
      expect(organizerEmail).toBeDefined();
      expect(createdBooking.appsStatus).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            failures: 1,
            success: 0,
          }),
        ])
      );

      expectBookingCreatedWebhookToHaveBeenFired({
        booker,
        organizer,
        location: "New York",
        subscriberUrl: "http://my-webhook.example.com",
      });
    },
    timeout
  );

  test(
    "confirming a pending booking via handleConfirmation still sends confirmation emails and records appsStatus when all integrations fail",
    async ({ emails }) => {
      const handleNewBooking = getNewBookingHandler();
      const booker = getBooker({ email: "booker@example.com", name: "Booker" });
      const organizer = getOrganizer({
        name: "Organizer",
        email: "organizer@example.com",
        id: 101,
        schedules: [TestData.schedules.IstWorkHours],
        credentials: [getGoogleCalendarCredential()],
        selectedCalendars: [TestData.selectedCalendars.google],
        destinationCalendar: {
          integration: "google_calendar",
          externalId: "organizer@google-calendar.com",
        },
      });

      await createBookingScenario(
        getScenarioData({
          eventTypes: [
            {
              id: 1,
              slotInterval: 30,
              requiresConfirmation: true,
              length: 30,
              users: [{ id: 101 }],
            },
          ],
          organizer,
          apps: [TestData.apps["google-calendar"]],
        })
      );

      const mockBookingData = getMockRequestDataForBooking({
        data: {
          eventTypeId: 1,
          responses: {
            email: booker.email,
            name: booker.name,
            location: { optionValue: "", value: "New York" },
          },
        },
      });

      const createdBooking = await handleNewBooking({ bookingData: mockBookingData });
      await expectBookingToBeInDatabase({
        uid: createdBooking.uid!,
        eventTypeId: mockBookingData.eventTypeId,
        status: BookingStatus.PENDING,
      });

      resetTestEmails();
      mockCalendarToCrashOnCreateEvent("googlecalendar");

      const dbBooking = await prismaMock.booking.findUniqueOrThrow({
        where: { id: createdBooking.id },
        select: {
          id: true,
          uid: true,
          startTime: true,
          endTime: true,
          title: true,
          description: true,
          customInputs: true,
          location: true,
          status: true,
          metadata: true,
          smsReminderNumber: true,
          userId: true,
          userPrimaryEmail: true,
          eventTypeId: true,
          iCalUID: true,
          eventType: {
            select: {
              id: true,
              title: true,
              description: true,
              length: true,
              price: true,
              currency: true,
              requiresConfirmation: true,
              metadata: true,
              slug: true,
              bookingFields: true,
              hideOrganizerEmail: true,
            },
          },
          user: {
            select: {
              id: true,
              username: true,
              email: true,
              name: true,
              timeZone: true,
              locale: true,
              destinationCalendar: true,
            },
          },
          attendees: {
            select: {
              name: true,
              email: true,
              timeZone: true,
              locale: true,
              phoneNumber: true,
            },
          },
        },
      });

      const tOrganizer = await getTranslation(dbBooking.user?.locale ?? "en", "common");
      const evt: CalendarEvent = {
        type: dbBooking.eventType?.slug as string,
        title: dbBooking.title,
        description: dbBooking.eventType?.description ?? null,
        bookerUrl: WEBAPP_URL,
        startTime: dbBooking.startTime.toISOString(),
        endTime: dbBooking.endTime.toISOString(),
        organizer: {
          id: dbBooking.user?.id,
          email: dbBooking.userPrimaryEmail || dbBooking.user?.email || organizer.email,
          name: dbBooking.user?.name || organizer.name,
          username: dbBooking.user?.username || organizer.username,
          timeZone: dbBooking.user?.timeZone || organizer.timeZone,
          language: { translate: tOrganizer, locale: dbBooking.user?.locale ?? "en" },
        },
        attendees: dbBooking.attendees.map((att) => ({
          name: att.name,
          email: att.email,
          timeZone: att.timeZone,
          language: { translate: tOrganizer, locale: att.locale ?? "en" },
        })),
        location: dbBooking.location,
        destinationCalendar: dbBooking.user?.destinationCalendar ? [dbBooking.user.destinationCalendar] : [],
        hideOrganizerEmail: dbBooking.eventType?.hideOrganizerEmail ?? false,
        uid: dbBooking.uid,
        iCalUID: dbBooking.iCalUID,
      };

      const traceContext = distributedTracing.createTrace("acceptance_confirm_booking");

      await handleConfirmation({
        user: {
          ...dbBooking.user!,
          credentials: organizer.credentials,
          destinationCalendar: organizer.destinationCalendar,
        },
        evt,
        bookingId: dbBooking.id,
        booking: dbBooking,
        prisma: prismaMock as unknown as PrismaClient,
        traceContext,
      });

      await expectBookingToBeInDatabase({
        uid: createdBooking.uid!,
        eventTypeId: mockBookingData.eventTypeId,
        status: BookingStatus.ACCEPTED,
      });

      const sentEmails = emails.get() ?? [];
      expect(sentEmails.some((e: any) => String(e.to).includes(organizer.email))).toBe(true);
      expect(sentEmails.some((e: any) => String(e.to).includes(booker.email))).toBe(true);

      expect(evt.appsStatus).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            failures: 1,
            success: 0,
          }),
        ])
      );
    },
    timeout
  );

  it("handleAppsStatus aggregates failure counts when merging with existing reqAppsStatus", () => {
    const existingReqAppsStatus: AppsStatus[] = [
      {
        appName: "Google Calendar",
        type: "google_calendar",
        success: 1,
        failures: 0,
        errors: [],
        warnings: [],
      },
    ];
    const results: EventResult<AdditionalInformation>[] = [
      {
        appName: "Google Calendar",
        type: "google_calendar",
        success: false,
        uid: "event-uid-1",
        originalEvent: {} as CalendarEvent,
        calError: "Calendar API error",
        calWarnings: ["Token expired"],
      },
    ];

    const aggregated = handleAppsStatus(results, null, existingReqAppsStatus);
    expect(aggregated).toEqual([
      expect.objectContaining({
        appName: "Google Calendar",
        type: "google_calendar",
        success: 1,
        failures: 1,
        errors: ["Calendar API error"],
        warnings: ["Token expired"],
      }),
    ]);
  });

  it("handleAppsStatus reports failure status cleanly when reqAppsStatus is undefined", () => {
    const results: EventResult<AdditionalInformation>[] = [
      {
        appName: "Google Calendar",
        type: "google_calendar",
        success: false,
        uid: "event-uid-2",
        originalEvent: {} as CalendarEvent,
        calError: "Calendar API error",
      },
    ];

    const status = handleAppsStatus(results, null, undefined);
    expect(status).toEqual([
      expect.objectContaining({
        appName: "Google Calendar",
        type: "google_calendar",
        success: 0,
        failures: 1,
        errors: ["Calendar API error"],
      }),
    ]);
  });
});
