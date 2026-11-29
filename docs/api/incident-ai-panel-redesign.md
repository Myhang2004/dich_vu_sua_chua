# Customer AI panel redesign — 2026-11-24

## Scope

The real `IncidentAnalysisPanel` now uses a dedicated stylesheet. Results begin
with a prominent suggested problem card and an explicit apply action. A matching
selected problem is shown as a green checked status, rather than a disabled button.
Observations follow as compact icon-led text; follow-up questions use a neutral
background. One reference-only disclaimer remains at the bottom. The large blue
information alert and the catalogue badge were removed.

Quota is shown in the footer with native expandable details, including Vietnam
reset time (`Asia/Ho_Chi_Minh`) and clarification that this is FixLink's internal
quota. No quota limits, reset boundaries or provider policies were changed.

Retry opens an explicit confirmation. Cancel retains the current result; confirm
prepares a new input form, clears consent and does not submit automatically.
Existing API methods, request identity, polling, persistence and apply validation
remain in use. No database or backend changes were made for this redesign.

## Verification

- Frontend TypeScript/production build passed; component lint passed. Existing
  large bundle warning remains.
- The actual component was rendered in Chrome using a local isolated Vite fixture
  on 5176, with an Axios fixture adapter and no backend proxy or Gemini call.
  Test files and browser profiles remain in ignored `.cache/ai-redesign-preview`.
- Desktop viewport 882px: identical applied fixture decreased from 681px before
  redesign to 476px after redesign (30.1%). This is a fixture-specific measurement;
  height varies with actual response text and number of suggestions.
- Actual iframe viewport 390px: result height 504px; no horizontal overflow.
- Applied state displayed the green check status; zero blue information alerts;
  quota details appeared in the footer.
- Fixture interaction verified retry confirmation, cancellation retaining results,
  consent reset after confirmation, and zero extra submissions during preparation.

Final screenshots: `.cache/ai-redesign-preview/desktop-final.png` and
`.cache/ai-redesign-preview/mobile-final.png`. No data was written to main 3306.
