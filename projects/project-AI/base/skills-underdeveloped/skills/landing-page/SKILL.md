---
name: landing-page
description: Personalized workflow for building landing pages with a Hero, About, and Contact section, grounded in real design references and deliberately avoiding generic "AI-template" looks. Defaults to Node.js + TypeScript + React for fast loading and smooth transitions; includes stack references for Laravel, Flask, and ASP.NET when the user asks for them. Use this skill whenever the user mentions a landing page, hero section, one-page site, portfolio front page, product page, "make me a website/page", or wants a page with about/contact sections, even if they don't say "landing page" explicitly.
---

# Landing Page (Sai's personalized skill)

Build landing pages that feel designed by a person with a point of view, not generated from a template. Every page has three parts: **Hero**, **About**, **Contact**.

The reasoning behind the whole skill: a default is a choice nobody made. Pages built from defaults converge on the same look, so each major decision should trace back to a reference or a stated reason.

## Workflow

1. **Get references first.** Without them, layouts drift toward the same centered-gradient-cards page everyone recognizes.
   - Ask Sai for 1-3 reference sites, screenshots, or moods. If none are given, search the web for 2-3 real sites in the same niche or mood.
   - Write one line per reference: *"From [site]: [principle]."* Borrow principles, never layouts or assets.
2. **Do the pre-code check** in `references/anti-template.md` (section 5): the page's one distinctive idea, a type pairing and palette (bent toward the references, not copied from the recipe table as-is), and a rhythm map where Hero, About, and Contact each look structurally different from their neighbor.
3. **Pick the stack** (below). Default is React + TypeScript.
4. **Build** the three sections using the rules below.
5. **Run the pre-ship check** (`anti-template.md`, section 6) and the speed checks, then hand over the files.

If the subject of the page is missing, ask one short question. Otherwise state assumptions in a line and build.

## Sections

Pattern options for each section live in `references/anti-template.md` (section 3). Choose one and adapt it, since the goal is a decision, not a paste.

**Hero**: the first screen carries the whole identity. One clear statement of who/what, one primary action, and one distinctive visual decision (typography, layout, or motion). Content should be visible immediately, with no blocking spinners.

**About**: the story or substance behind the page, written specifically: concrete details, real names, real numbers when available, visible placeholders when not. Its layout must differ from the hero's rhythm.

**Contact**: low-friction. Direct links (email, socials) and/or a working form with real labels, visible focus, and clear success and error states. In a static React build, wire the form to a configurable placeholder endpoint and tell Sai what to plug in.

**Copy** everywhere follows `anti-template.md` section 4: plain first line, nouns over abstractions, no sentences a competitor could reuse, and no invented testimonials, logos, or stats.

## Stack selection

| Situation | Stack | Read |
|---|---|---|
| Default / not specified | Node.js + TypeScript + React (Vite) | `references/react-ts.md` |
| User asks for PHP / Laravel | Laravel (Blade, Vite assets) | `references/laravel.md` |
| User asks for Flask / Python | Flask + Jinja | `references/flask.md` |
| User asks for ASP.NET / C# | ASP.NET Core (Razor Pages) | `references/aspnet.md` |

Flask is a last-choice option: use it only when the task explicitly asks for it. The default stack gives faster loads and smoother transitions for landing pages, so any other stack needs a reason from the user.

Read only the reference file for the chosen stack. The design rules in `anti-template.md` apply to every stack.

## Speed and transitions

- Ship the minimum JS; lazy-load anything below the fold.
- Animate only `transform` and `opacity`; reuse one easing curve; respect `prefers-reduced-motion` by removing movement.
- Keep CSS small; use system or self-hosted fonts with `font-display: swap`.
- Images: modern formats, explicit width/height, `loading="lazy"` below the fold.
- Aim for no layout shift and a fast first paint. If a build tool is available, run the build and confirm it passes.

## Output

Deliver a runnable project (or a single file for very small pages) with a short README on how to run it. In the reply, give two or three sentences: what was built, which references shaped it, and any assumptions. The files are the deliverable, so keep the reply short.
