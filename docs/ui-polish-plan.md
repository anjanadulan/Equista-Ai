# UI polish plan

Goal: make Equista feel polished and fluid, using [Fluid Functionalism](https://www.fluidfunctionalism.com/) for motion and surfaces.

Source: a code-only audit of the app's UI (shell and design system, workspace screens, auth/public/offline pages), plus a read of the Fluid Functionalism docs. Nothing has been checked in a running browser yet.

## What's making it feel rough

1. **Two looks are fighting each other.** Most screens use a hand-written `.eq-theme` colour set (green, purple, pink) in `app/workspace/workspace.css`. Separately, `app/globals.css` has shadcn colour tokens with a different green. There are about 30 font sizes, around 6 corner sizes and 5 one-off shadows.
2. **Dark mode is half-broken.** `.eq-theme` forces `color-scheme: light`, so the global `d` hotkey (`components/theme-provider.tsx`) only switches the shadcn pieces and leaves pages mixed.
3. **Almost nothing moves.** Dialogs, sheets, selects, comboboxes and the mobile menu just appear and vanish. Buttons don't react when pressed. Filtering and paging jump instantly. Under reduced motion the spinner flickers at 0.01ms instead of stopping.
4. **There are gaps between and after screens.** Only the rewards page has a `loading.tsx`, so every other workspace page goes blank while loading. Some actions give no feedback at all:
   - match feedback in `components/workspace/report-matches.tsx`
   - retire in `components/workspace/staff-forms.tsx`
   - dismiss and watchlist-off in `components/workspace/private-community.tsx`
5. **Mobile has small problems.**
   - The menu pushes the page down. It doesn't close on Escape or an outside click, and it doesn't manage keyboard focus.
   - Inputs are 0.86rem (under 16px), so iOS Safari zooms in when you tap them.
   - Some labels are under 11px.

## Plan

Each phase is one local commit.

### Phase 1: one token layer (foundation)

- Merge the `--eq-*` colours into the shadcn tokens in `app/globals.css`, and give `.dark` real values. Remove `color-scheme: light` from `.eq-theme`.
- Use one radius ladder and a 4-step shadow scale (Fluid's elevation levels). Replace the literal px values in `workspace.css` and `workspace-controls.module.css`.
- Adopt a 6-role type scale (display, title, subtitle, body, caption, micro), with no text under 12px.
- Remove the unused Geist Mono font, the self-referencing `--font-*` entries in `@theme inline`, and the dead `.eq-controls*` CSS.
- Set the minimum input font size to 16px.

### Phase 2: Fluid Functionalism motion

- Add `motion` and Fluid's springs:
  `npx shadcn@latest add https://www.fluidfunctionalism.com/r/springs.json`
  | Token | Duration | Bounce | Use |
  |---|---|---|---|
  | `spring.fast` | 80ms (closing 60ms) | 0 | hover, focus, tooltips |
  | `spring.moderate` | 160ms (closing 120ms) | 0 | tabs, dropdowns, drawers |
  | `spring.slow` | 240ms (closing 160ms) | 0.12 | dialogs, large surfaces |

  Closing always uses its own faster animation, not the opening one.
- Pull in the Base UI versions (`r/base/*.json`) of button, dialog, select and tabs.
- Add `use-fluid-hover` so the highlight glides between items in the sidebar nav, the segmented filters and lists.
- Use `Elevated` surfaces: offset 2 for popovers and selects, offset 4 for dialogs.
- Animate items in and out when filters change, slide in notice banners, and add an `:active` press effect to every action.
- Turn on view transitions in `next.config.ts` so moving between workspace pages crossfades.
- Make reduced motion turn animation off completely (`animation: none` on the spinner) instead of the 0.01ms trick, and apply it app-wide rather than only inside `.eq-theme`.

### Phase 3: smooth states

- Add skeleton `loading.tsx` files for search, review, reports and claims, shaped like the real rows and cards.
- Every action gets a pending state and a visible result.
  - Add a small toast for actions with no visible result.
  - Use optimistic updates for match feedback and the watchlist.
  - Swap the hand-rolled busy flags in `reports.tsx` and `desk-forms.tsx` for `useActionState` pending.
- Add root `app/not-found.tsx`, `app/error.tsx` and `app/global-error.tsx`, styled like the rest of the app.
- Style `app/offline/page.tsx`: it doesn't import `workspace.css` or use `.eq-theme`. Its "Try again" should reload the page instead of linking to `/workspace`.

### Phase 4: details

- Turn the mobile menu into a proper sheet that closes on Escape, keeps keyboard focus inside and hands it back on close.
- Remove the duplicate topbar items: sign-out, the search icon and the account link next to the avatar.
- Make `tags-forms.tsx` use `Input`, `Textarea` and `ChoiceField` like the other forms, and confirm before deactivating a tag.
- Add a required-field marker to `Field`.
- Translate the raw status text in `claims.tsx`, and stop `staff.tsx` showing raw IDs.
- Take the hover effect off the stat tiles in `analytics.tsx` that can't be clicked.
- Make `charts.tsx` use the colour tokens instead of hard-coded hex.
- Shrink the landing tagline so it isn't bigger than the page heading.

## Decisions

- **Icons:** keep Phosphor rather than switching to Fluid's default lucide.
- **Installing Fluid components:** don't use `--overwrite`, so stock files like `components/ui/button.tsx` aren't replaced blindly. Bring them in one at a time and adapt each.
- **Font:** load Inter with the optical-size axis (`axes: ["opsz"]`), which Fluid needs.
- **Error boundaries:** `app/workspace/error.tsx` takes `retry`. That is correct for Next 16 (see `node_modules/next/dist/docs`), so it needs no change.
