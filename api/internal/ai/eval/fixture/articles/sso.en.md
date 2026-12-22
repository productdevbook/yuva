# Single sign-on for teams

Single sign-on lets members use the account of your company to open Fernquay. It is part of Chain.

## What works

Every service that speaks SAML 2.0 or OpenID Connect. We have steps for Microsoft Entra ID, Google Workspace and Okta in the page of the settings.

## Set it up

1. Open Settings, then Security, then Single sign-on.
2. Prove that the domain is yours: add the TXT record that is shown.
3. Copy the two addresses into your service.
4. Enter the address of your service and its certificate here.
5. Press Test. Only after a successful test can you turn it on.

## Who can still use a password

After turning it on, members with an address of the domain sign in with single sign-on only. Owners keep their password as an emergency way in. Members with other addresses, such as an accountant, go on as before.

## New members by themselves

Turn on Create members at first sign-in and choose a role. New members count towards your plan. Without this you still have to invite people.

## When somebody leaves

A person removed at your service can no longer sign in here. An open session ends after at most 12 hours. To end it at once, remove the member in Fernquay too. Automatic removal (SCIM) is not available.

## The certificate expires

Certificates of SAML usually last a year. We send a mail to owners 30, 7 and 1 day before the end. Add the new certificate next to the old one; both work until you remove one.

## Locked out

If nobody can sign in any more, an owner signs in with password and second step and turns single sign-on off.
