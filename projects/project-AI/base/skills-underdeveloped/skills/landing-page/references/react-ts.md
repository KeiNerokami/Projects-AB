# Default stack: Node.js + TypeScript + React (Vite)

Chosen for fast loading (small bundles, code splitting) and smooth transitions (component-level animation control).

## Setup

```bash
npm create vite@latest <name> -- --template react-ts
cd <name> && npm install && npm run dev
```

## Suggested structure

```
src/
  main.tsx
  App.tsx
  sections/
    Hero.tsx
    About.tsx
    Contact.tsx
  components/        # small shared pieces (Button, Reveal, etc.)
  styles/
    tokens.css       # colors, type scale, spacing as CSS variables
    global.css
```

## Conventions

- Strict TypeScript; type all props and form state.
- Styling: plain CSS with variables (or CSS modules). Add Tailwind or a UI kit only if the user asks, since both can push the page toward the generic look.
- Transitions: CSS transitions or the Web Animations API first. Reach for `framer-motion` only if choreography truly needs it, and lazy-load it.
- Scroll reveal: a small `Reveal` component using `IntersectionObserver`, disabled under `prefers-reduced-motion`.
- Lazy-load below-the-fold sections with `React.lazy` + `Suspense` (fallback should match final layout to prevent shift).
- Contact form: controlled inputs, client-side validation, `fetch` to a configurable endpoint (`VITE_CONTACT_ENDPOINT`), visible success/error state.
- Accessibility: semantic landmarks (`header`, `main`, `section`, `footer`), visible focus, real labels, sufficient contrast.

## Before handing over

```bash
npm run build   # must pass with no TypeScript errors
```
