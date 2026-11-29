# Modern Home Service customer dashboard

## UI-only scope

Only the customer dashboard, decorative appliance artwork and read-only display
helpers changed. API modules/endpoints, database, authentication, Matching, AI
analysis, PayPal, voucher and backend state transitions were not changed.
The existing `openRequest` navigation precedence is retained.

The welcome area shows multiple appliances and one prominent create-request CTA.
Three separate statistics cards distinguish active requests, future accepted
appointments, and completed repairs. The AI introduction links to the existing
/requests/new flow and does not invoke an AI analysis.

Request cards derive device/problem text from the server-generated title; known
device names get corresponding icons, while unknown categories use a generic icon.
The request code is secondary. Explicit details controls use existing navigation.

Client-side filters operate on the requests returned by the existing list API.
Attention requests sort before other requests without mutating the API array.
The show-more control reveals five additional fetched items at a time, with a
separate compact/reset action. If API total exceeds the
loaded items, the UI states that only recent loaded requests are being filtered.

## Data boundaries

- Quote and completion reminders require explicit corresponding request states
  and a booking that can open the existing details screen.
- Inspection/repair reminders require UNPAID and a positive known amount, and do
  not prompt another payment while a transfer is pending/confirmed.
- Preferred technician invitations are not described as customer confirmations.
- Open/automatic dispatch does not become a false customer action.
- No missing-review badge is inferred: the existing list response does not tell
  whether a customer review has already been submitted. Review remains available
  in the existing service details flow.
- Upcoming appointments are future accepted bookings belonging to the latest
  booking selected for that request; past/terminal bookings are excluded.
- The dashboard does not retrieve additional request details, reviews or AI usage
  and does not call write/payment endpoints.

## Verification

Pure display-helper tests cover title/icon fallback, customer/technician action
distinction, paid/waived/unknown fees, pending transfers, review-data absence,
schedule reminders, filters, appointment boundaries and available destinations.

The actual page was rendered in an isolated Vite/Chrome fixture with a mock auth
context and an Axios adapter that blocks other endpoints. Desktop 1342px rendered
five cards without page overflow; real iframe viewports 390px and 320px were
visually inspected. A long-status mobile title squeeze was corrected with a grid.
The filter strip scrolls within itself on narrow screens.

Fixture interaction: initial five cards; attention three; ended one; cancelled one.
The latest 12-item fixture verified show-more 5 → 10 → 12 and collapse back to 5.
Contextual action labels still open the existing booking/details route; no
confirmation or payment is submitted by the dashboard. AI CTA navigated to
/requests/new. Empty state and the absence of tasks/appointments were also checked.
No Gemini calls or real database writes were used. Preview assets remain ignored
under .cache/ui-dashboard-review; they are not production data or application code.

## Compact card follow-up

On identical desktop fixtures, action cards decreased from 229px to 176px (23%).
Other sample cards decreased from 213px to 176px. No text was truncated. Repeated
inner background blocks were removed and spacing reduced. Device descriptions
use a darker green; metadata retains a secondary hierarchy.

Only the display label of open technician search is shortened. Assignment and
service states are not changed. Desktop sidebar uses sticky positioning below
the header, with a bounded scroll area; mobile remains in normal document flow.
Desktop and mobile 390px were visually checked with the actual component and
fixture-only transport. Build/lint and 11 pure presentation tests passed.
