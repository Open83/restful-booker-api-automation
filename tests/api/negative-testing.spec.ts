import { test, expect } from '@playwright/test';
import { BookingClient } from '../../src/api/clients/booking-client';
import { AuthClient } from '../../src/api/clients/auth-client';
import { getConfig } from '../../src/api/config';
import { validBooking } from '../../src/api/test-data/booking-data';

const config = getConfig();

test.describe('Negative Testing', () => {
  let bookingClient: BookingClient;
  let authClient: AuthClient;

  test.beforeEach(async ({ request }) => {
    bookingClient = new BookingClient(request, config.baseURL);
    authClient = new AuthClient(request, config.baseURL);
  });

  test('POST /booking with zero price should be accepted', async () => {
    const bookingWithZeroPrice = {
      ...validBooking,
      totalprice: 0,
    };

    const response = await bookingClient.createBooking(bookingWithZeroPrice);
    expect(response.bookingid).toBeGreaterThan(0);
  });

  // The three tests below pin what this API really does with invalid input: it accepts the payload (HTTP 200)
  // and stores it. Each one used to assert `expect(response.ok).toBeTruthy()`, but `ok` is a method on
  // APIResponse, so the bare reference is always truthy and the assertion could never fail. They now assert the
  // status code, the response body and a read-back from GET /booking/{id}. If the API starts validating input
  // (HTTP 400) or stores something different, they fail.

  test('POST /booking with negative price is accepted and stored as sent', async () => {
    const bookingWithNegativePrice = {
      ...validBooking,
      totalprice: -100,
    };

    const response = await bookingClient.postResponse('/booking', bookingWithNegativePrice);
    expect(response.status()).toBe(200);

    const created = await response.json();
    expect(created.bookingid).toBeGreaterThan(0);
    expect(created.booking.totalprice).toBe(-100);

    const stored = await bookingClient.getBooking(created.bookingid);
    expect(stored.totalprice).toBe(-100);
  });

  test('POST /booking with invalid date format is accepted and the date is silently corrupted', async () => {
    const bookingWithInvalidDate = {
      ...validBooking,
      bookingdates: {
        checkin: 'invalid-date',
        checkout: '2025-03-20',
      },
    };

    const response = await bookingClient.postResponse('/booking', bookingWithInvalidDate);
    expect(response.status()).toBe(200);

    const created = await response.json();
    // The API does not reject the value and does not keep it either: it stores a mangled string, not a date.
    const storedCheckin: string = created.booking.bookingdates.checkin;
    expect(storedCheckin).not.toBe('invalid-date');
    expect(storedCheckin).not.toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(created.booking.bookingdates.checkout).toBe('2025-03-20');

    const stored = await bookingClient.getBooking(created.bookingid);
    expect(stored.bookingdates.checkin).toBe(storedCheckin);
  });

  test('POST /booking with checkout before checkin is accepted and stored as sent', async () => {
    const bookingWithBackwardDates = {
      ...validBooking,
      bookingdates: {
        checkin: '2025-03-20',
        checkout: '2025-03-15',
      },
    };

    const response = await bookingClient.postResponse('/booking', bookingWithBackwardDates);
    expect(response.status()).toBe(200);

    const created = await response.json();
    expect(created.booking.bookingdates).toEqual({ checkin: '2025-03-20', checkout: '2025-03-15' });

    const stored = await bookingClient.getBooking(created.bookingid);
    expect(stored.bookingdates).toEqual({ checkin: '2025-03-20', checkout: '2025-03-15' });
  });

  test('PUT /booking with incomplete booking data should return 400', async () => {
    const token = await authClient.createToken(config.auth.username, config.auth.password);
    const createResponse = await bookingClient.createBooking(validBooking);
    const bookingId = createResponse.bookingid;

    const incompleteBooking = {
      firstname: 'John',
    };

    const response = await bookingClient.putResponse(`/booking/${bookingId}`, incompleteBooking, token);
    expect(response.status()).toBe(400);
  });

  test('GET /booking with string ID should return 404', async ({ request }) => {
    const response = await request.get(`${config.baseURL}/booking/abc123`);
    expect(response.status()).toBe(404);
  });

  test('POST /auth with special characters returns successful response', async () => {
    const response = await authClient.createTokenResponse('admin<script>', 'password');
    expect(response.status()).toBe(200);
  });

  test('POST /booking with very long string fields is accepted', async () => {
    const longString = 'A'.repeat(1000);
    const bookingWithLongField = {
      firstname: longString,
      lastname: validBooking.lastname,
      totalprice: validBooking.totalprice,
      depositpaid: validBooking.depositpaid,
      bookingdates: validBooking.bookingdates,
    };

    const response = await bookingClient.postResponse('/booking', bookingWithLongField);
    expect(response.status()).toBe(200);
  });
});
