# FieldMetrik

## Who uses it, and on what

FieldMetrik is a **desktop web app**. Construction contractors use it on laptops and desktop computers, in the browser. It is **not a mobile app**: don't describe it as one, and don't design the app around phones.

- **Design desktop-first at 1440px.** Lay out every app screen for a 1440px-wide window first.
- **Support down to 1024px.** App screens must stay usable, with no sideways scrolling or clipped content, from 1440px down to 1024px. Below 1024px is not a design target for the app.
- **The public landing page (`app/page.tsx`) must still work on phones.** Visitors may open it from a link on their phone, so it must stay readable and usable at 375px, as well as at 1440px.
