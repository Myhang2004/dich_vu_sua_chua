# UI refresh scope and first sample

The initial sample is the customer dashboard only. Preserve API calls, request
status mapping, statistics calculations, booking selection, navigation handlers,
notifications, authentication and all backend workflows. No database changes.

Visual direction: warm white background, FixLink green for the primary action,
thin neutral borders, 12px cards, limited shadows and color accents, consistent
page width and spacing. Keep operational status colors meaningful.

First sample: compact welcome area with decorative appliance artwork, one primary
create-request action, a unified statistics strip, flat recent-request rows and a
smaller service guide. Mobile retains the same navigation and request actions.

Remaining review areas: customer request form/details/payment, technician job
views, Admin dashboards/tables, shared responsive typography and empty/error states.
Do not apply a global theme overhaul before reviewing the first sample.

## First sample verification

Frontend build and page lint passed. The function body preceding the JSX return
(hooks, API loading, calculations, status map and request navigation) was compared
byte-for-byte with the local pre-edit snapshot and is unchanged. Existing JSX
request handlers, request conditions and notification component were retained.

The actual DashboardPage was rendered with a local fixture-only Axios adapter and
mock AuthContext on an isolated preview server, with no main backend proxy.
Desktop 1342px rendered three sample requests without horizontal overflow; the
empty state rendered zero. The create-request button navigated to /requests/new.
A true 390px iframe was visually checked; a nested icon span sizing issue was
corrected and the mobile view inspected again. Test assets remain under ignored
.cache/ui-dashboard-review. No real API requests or database writes were used.

The other application screens and shared global theme have not been redesigned
in this first sample. Existing large frontend bundle warning remains.
