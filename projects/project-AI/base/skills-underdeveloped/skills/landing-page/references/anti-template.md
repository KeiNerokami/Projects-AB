# The Anti-Template

A guide for making landing pages that feel authored, not generated. Read it before designing, and check the plan against the last section before coding.

The rule underneath everything: **every major choice should trace back to a reference or a reason.** A default is a choice nobody made.

---

## 1. The tells (what reads as "AI page")

**Layout**
- Centered hero: badge pill, huge headline, subtext, two buttons (one filled, one ghost)
- Three equal feature cards in a row, each with an icon
- Every section centered, same vertical padding, same card radius
- Sticky blurred navbar with logo left, four links, CTA right

**Visual**
- Purple-to-blue gradients, glowing blurred blobs, glassmorphism on everything
- Dark mode with neon accents by default
- Emoji or generic line icons used as decoration
- Soft shadows plus rounded-2xl on every surface

**Type**
- Inter or system-ui for everything, one weight step between heading and body
- Gradient text on headlines

**Copy**
- "Revolutionize", "Empower", "Seamless", "Unlock", "Elevate", "Cutting-edge"
- Invented testimonials, fake logos, made-up stats ("10x faster")
- Sections titled "Features", "How it works", "Get started"

---

## 2. Principles that replace them

1. **One big idea per page.** A typographic voice, an asymmetric grid, a color story, or a signature motion. The rest of the page supports it quietly.
2. **Type does the design work.** Big scale contrast (e.g. 12px labels next to 120px display), real pairings, deliberate case and weight.
3. **Break the rhythm.** Alternate dense and airy, left-aligned and offset, full-bleed and contained. No two adjacent sections should share a layout.
4. **Specific beats polished.** Real names, places, numbers, and details. Where facts are missing, leave a visible placeholder like `[your number here]`, never invent one.
5. **Restraint in color.** Two or three colors with jobs (ground, ink, one accent). Contrast first, mood second.
6. **Motion explains structure.** One or two transitions that clarify hierarchy. Not everything fades in.

---

## 3. Recipes (starting points, not templates)

Pick one per project, then bend it toward the references. Fonts are all free (Google Fonts or self-hostable).

### Type pairings
| Mood | Display | Body | Accent/labels |
|---|---|---|---|
| Editorial, warm | Fraunces | Work Sans | IBM Plex Mono |
| Literary, calm | Newsreader | Newsreader | DM Mono |
| Technical, sharp | Bricolage Grotesque | Literata | JetBrains Mono |
| Bold, poster-like | Anton or Bebas Neue | Public Sans | Space Mono |

Avoid defaulting to Inter and Space Grotesk; both are now the "generated" fingerprint.

### Palettes (ground / ink / accent)
| Mood | Ground | Ink | Accent |
|---|---|---|---|
| Paper & ink | `#F3EEE4` | `#1B1A17` | `#C2410C` |
| Night library | `#14110F` | `#EDE6D8` | `#D9A441` |
| Cold print | `#E9EEF2` | `#0E1A24` | `#1F5FBF` |
| Moss | `#DDE3D3` | `#1F2A1C` | `#B4472A` |

Check text contrast (WCAG AA) on every pairing.

### Hero patterns
- **Type wall:** headline at 12-18vw, cropped or overlapping the edge, one small line of supporting text tucked in a corner.
- **Offset split:** 7/5 column split, text hangs off a baseline grid, image or object sits misaligned on purpose.
- **Index hero:** a numbered list of what this is ("01 Builder / 02 Writer / 03 Observer") acting as both identity and navigation.
- **Statement + one interaction:** a single sentence with one word that responds to hover or scroll.

### About patterns
- **Marginalia:** a narrow column of small notes/dates beside a wide reading column.
- **Timeline with texture:** dated entries with concrete details, not job-title bullets.
- **Two-voice:** a short "official" paragraph next to a short "honest" one.

### Contact patterns
- **Sentence form:** "Hi, I'm [name], I'd like to talk about [topic], reach me at [email]." with inline inputs.
- **Direct links first:** email as a large text link, form second and optional.
- Always: real labels, visible focus, clear success and error states, no dead-end submits.

### Motion
- Reveal via `transform` + `opacity` only, 300-600ms, one easing curve reused everywhere (e.g. `cubic-bezier(.2,.7,.2,1)`).
- Stagger only within a group, never across the whole page.
- Honor `prefers-reduced-motion` by removing movement, not just shortening it.

---

## 4. Copy rules

- Lead with what it is and who it's for, in plain words, in the first line.
- Replace abstractions with nouns: not "streamline workflows" but what actually gets done.
- Cut any sentence that could appear on a competitor's site unchanged.
- Section titles should say something ("What I've shipped", "Why this exists"), not label a slot ("Features").

---

## 5. Pre-code check

Write these before touching code:

1. **References:** for each, one line: *"From [site]: [principle]."*
2. **The one idea:** what is this page's single distinctive decision?
3. **Type + palette:** which recipe, and how is it bent?
4. **Rhythm map:** Hero / About / Contact as three thumbnails, and each must look structurally different from its neighbor.

## 6. Pre-ship check

- [ ] Could this page be swapped onto another brand with only a logo change? If yes, push it further.
- [ ] No tell from section 1 is present without a reason.
- [ ] No invented testimonials, logos, or statistics.
- [ ] One clear primary action per screen.
- [ ] Contrast, focus states, and reduced-motion verified.
- [ ] Loads fast: small JS, explicit image sizes, no layout shift.
