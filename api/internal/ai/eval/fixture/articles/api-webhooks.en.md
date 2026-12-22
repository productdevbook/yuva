# API and webhooks

The API is part of Chain. It is meant for developers.

## Keys

Open Settings, then Developers, and press Create key. A key is shown once. Choose what it may do: read or write, for bookings, customers and payments. Give each program a key of its own, so you can remove one without stopping the others. A key does not expire, but we recommend a new one every year.

## Limits

120 requests a minute for each key. After that the answer is 429 with the header Retry-After. Lists give 100 entries for each page.

## Address and version

The base address is https://api.fernquay.example/v2. Version 1 was switched off on 30 June 2026. Answers are JSON, times are in UTC.

## Webhooks

A webhook tells your program that something happened: booking.created, booking.moved, booking.cancelled, payment.paid, payment.refunded, customer.updated. Add an address that begins with https. Each message is signed; check the header Fernquay-Signature with the secret of the webhook.

If your server does not answer with a status from 200 to 299 within 10 seconds, we try again 8 times over 24 hours. After 3 days with nothing but errors the webhook is switched off and you get an e-mail. Messages can come twice or in another order; use the id of the event.

## Try it

Turn on Test mode in Developers. It gives you a second set of keys and a copy of the account without real customers. No e-mails are sent and cards are not charged.

## Without programming

There is no ready connection to automation services. With webhooks and the API you can connect them yourself.
