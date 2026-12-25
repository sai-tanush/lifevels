# Landing page plan (issue #45)

## User journey

```
Visitor ──► lifevels.cloud/
   │
   ├─ signed in? ── yes ──► 307 /dashboard              (middleware)
   │
   └─ no ──► Landing page (public, indexable on prod only)
              │  Hero · Features · How it works · Screens · Trust · FAQ · Final CTA · Footer
              │
              ├─ "Sign in" (header + final CTA) ──► /login ──► /dashboard
              │
              ├─ Primary CTA, signup mode = open ──► /signup ──► /verify-email ──► /welcome (onboarding) ──► /dashboard
              │
              ├─ Primary CTA, signup mode = allowlist ──► inline waitlist form (#waitlist)
              │        └─ email saved in system DB `waitlist` → "You're on the list" state
              │           (confirmation email deferred until MSG91 is live, #19)
              │           admin later adds the email to the allowlist → user can sign up
              │
              └─ Footer ──► /privacy · /terms · mailto contact
Auth pages (/login, /signup, …) show a "Lifevels" logo link back to `/`.
```

## Routing rules
- `/` renders the landing page when there is no valid session; with a session the middleware redirects to `/dashboard`.
- Public without a session: `/`, `/privacy`, `/terms`, `/sitemap.xml`, `/robots.txt`, `/opengraph-image`, plus the existing auth pages.
- Unknown signed-out routes still redirect to `/login?next=…`.

## SEO
- Root metadata: title, description, `metadataBase` from `APP_URL`, Open Graph and Twitter card, generated OG image.
- `robots.ts` and `sitemap.ts` (`/`, `/privacy`, `/terms`).
- Staging: when `APP_ENV !== "production"` (or the host is not `lifevels.cloud`), `robots.txt` disallows everything and pages send `noindex`.

## Design
- Follows `DESIGN.md` tokens. Mobile first. Light and dark mode. No stock gradients or emoji walls.
- Screenshots come from `docs/**/*.png` copied into `public/landing/`.
- Accessible: one h1, landmark regions, visible focus, AA contrast, axe clean.

## Work split
| Lane | Owner | Scope |
|---|---|---|
| A: landing + routing + SEO | worker | `src/app/(marketing)/**`, `src/app/page.tsx` removed/replaced, `src/middleware.ts`, `robots.ts`, `sitemap.ts`, OG image, auth logo link, e2e |
| B: legal + waitlist | worker | `/privacy`, `/terms` under `(marketing)/`, `waitlist` system table + migration, `joinWaitlist` server action, `WaitlistForm` component, `getPublicSignupMode()`, admin waitlist list |

Out of scope for now: analytics (optional in the issue), the waitlist confirmation email (blocked on #19).
