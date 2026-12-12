---
name: genogram-svg
description: Generate, validate, and render professional family genograms as SVG using SchemaTex. Use when the user asks to create, modify, interpret, or export a genogram, family relationship diagram, pedigree-like family map, or SVG genogram from natural-language family information.
---

# Genogram SVG Generation with SchemaTex

Use SchemaTex as the diagram engine for genograms.

The core workflow is:

Natural-language family information
→ extract family entities and relationships
→ construct SchemaTex genogram DSL
→ validate the DSL
→ fix validation errors
→ render SVG
→ save or present the SVG

Do not manually calculate SVG coordinates unless the user explicitly asks for custom SVG generation without SchemaTex.

## Core principle

The LLM understands the family structure.

SchemaTex handles:

- genogram symbols
- relationship geometry
- generation layout
- SVG generation
- semantic SVG metadata
- rendering consistency

Never replace the SchemaTex layout engine with manually positioned SVG elements when SchemaTex can represent the requested relationship.

## 1. Understand the user's family description

Extract three things first:

1. People
2. Family/parent-child relationships
3. Additional genogram attributes

Do not invent missing family information.

For every person, identify only attributes explicitly provided or safely inferable from the request.

Useful attributes include:

- sex/gender symbol
- birth year
- death year
- deceased status
- index person
- medical or condition information supported by SchemaTex
- relationship labels

Example input:

"John was born in 1950 and married Mary in 1975. They had Alice and Bob. Alice is the person we're focusing on."

Extract:

- John → male, born 1950
- Mary → female
- John ↔ Mary → marriage, 1975
- John + Mary → Alice
- John + Mary → Bob
- Alice → index person

Do not infer Mary's birth year or other information that was not provided.

## 2. Assign stable IDs

Every person needs a unique DSL identifier.

Use simple lowercase identifiers:

- john
- mary
- alice
- bob
- john_father
- mary_mother

Rules:

- IDs must be unique.
- Prefer lowercase snake_case.
- Do not use spaces in IDs.
- Keep IDs stable when modifying an existing diagram.
- Do not rename an existing person merely for stylistic reasons.

The displayed person name can be represented separately when supported by the SchemaTex syntax.

## 3. Build the minimum valid genogram first

Start with the smallest valid representation.

Basic structure:

genogram "Family Name"
  person_id [attributes]
  another_person [attributes]
  person_id -- another_person
    child_id [attributes]

Example:

genogram "Smith Family"
  john [male, 1950]
  mary [female, 1952]
  john -- mary
    alice [female, 1975, index]
    bob [male, 1978]

SchemaTex's documented genogram syntax uses:

- `genogram` for the diagram
- `[male]` / `[female]` for sex symbols
- years for birth/death information
- `deceased` for deceased people
- `index` for the index person
- `--` for a partnership
- indented people beneath a partnership for children
- relationship modifiers such as `-cutoff-`, `-hostile-`, and `-close-`

Use the minimum syntax necessary before adding optional detail.

## 4. Represent generations correctly

Parent-child relationships should be represented through the partnership that produced the children whenever possible.

Preferred:

genogram "Family"
  father [male, 1950]
  mother [female, 1952]
  father -- mother
    child [male, 1980]

Avoid constructing an arbitrary graph when a parent partnership can express the family structure.

For multiple generations, construct each partnership and nest the children appropriately.

Example:

genogram "Family"
  grandfather [male, 1920, deceased]
  grandmother [female, 1922, deceased]
  grandfather -- grandmother
    father [male, 1950]

  mother [female, 1952]
  father -- mother
    child [female, 1980, index]

Keep the family structure semantically meaningful rather than optimizing the textual representation for appearance.

## 5. Marriage and partnership labels

Use a relationship label when the user explicitly provides meaningful relationship information.

Example:

john -- mary "m. 1978"

Do not invent relationship dates.

If the user says:

"John and Mary married in 1978"

represent the relationship with the marriage label.

If the user only says:

"John and Mary are married"

use:

john -- mary

unless the SchemaTex syntax specifically requires a relationship annotation.

## 6. Divorce, separation, and other relationship states

Use SchemaTex's documented relationship syntax where supported.

Do not approximate specialized relationship states using arbitrary text labels if a native relationship type exists.

For example, SchemaTex supports relationship modifiers such as:

harry -cutoff- petunia
harry -hostile- dudley
harry -close- lily

Use these only when the user explicitly describes the corresponding relationship.

Never infer emotional relationships from ordinary family descriptions.

"John does not speak to his brother" may justify a cutoff relationship if the intended genogram semantics clearly match it.

"John dislikes his brother" should not automatically become `-hostile-` without sufficient context.

When uncertain, ask the user rather than silently encoding an interpretation.

## 7. Deceased people

Use `deceased` when the person is explicitly identified as deceased.

Example:

john [male, 1950, 1979, deceased]

Do not mark someone deceased merely because the user gave an old birth year.

A birth year by itself does not establish death.

## 8. Index person

Use `index` when the user identifies a person as the subject/index person.

Example:

alice [female, 1980, index]

If the user says:

"Make Alice the focus of the genogram."

Treat that as a request for Alice to be the index person unless the user clearly means something else.

Do not arbitrarily select an index person.

If no index person is specified, do not invent one.

## 9. Names and labels

Preserve the person's real name or supplied label.

Do not expose internal IDs as the person's display name unless SchemaTex requires that representation.

If the user provides ambiguous people such as:

"John's father" and "Mary's father"

create stable IDs such as:

john_father
mary_father

Use descriptive labels where SchemaTex supports them.

Do not collapse two people into one merely because their names are identical.

## 10. Medical or contextual information

Only encode medical conditions, diagnoses, behavioral information, or other sensitive information when:

1. The user explicitly provides it.
2. The requested genogram representation supports it.
3. Representing it is necessary for the requested diagram.

Do not diagnose people.

Do not infer diseases from symptoms.

Do not infer relationship problems from ordinary wording.

If the user gives sensitive information and asks for it to appear in the genogram, preserve the user's terminology rather than converting it into a medical diagnosis.

## 11. Validation is mandatory

Before producing a final SVG:

1. Validate the complete SchemaTex DSL.
2. Inspect every error.
3. Correct the DSL.
4. Validate again.
5. Render only after validation succeeds.

Prefer the SchemaTex MCP validation tool when available.

SchemaTex reports structured validation errors containing fields such as:

- `line`
- `column`
- `source`
- `message`
- `hint`

Use the line/source information to repair the exact offending DSL rather than rewriting unrelated sections.

Do not ignore validation errors.

## 12. Rendering

After successful validation, render the DSL through SchemaTex.

SchemaTex's rendering API returns a pure SVG string.

Use the MCP renderer when the SchemaTex MCP is available.

If working directly in a Node project, SchemaTex supports:

import { render } from 'schematex';

const svg = render(`
genogram "Smiths"
  john [male, 1950]
  mary [female, 1952]
  john -- mary
    alice [female, 1975, index]
`);

The rendered result is SVG.

Do not manually modify generated SVG unless the user explicitly requests post-processing.

## 13. Preview vs final rendering

For interactive development or iterative generation, a preview renderer may be used.

SchemaTex provides:

- `render()`
- `renderPreview()`
- `renderResult()`
- `parse()`
- `parseResult()`

`render()` is strict and should be preferred for a final artifact.

`renderResult()` is useful when diagnostics need to be inspected programmatically.

`renderPreview()` is useful when the interface needs a visible diagnostic SVG instead of failing silently.

For final output:

- validate
- render strictly
- save the resulting SVG

## 14. Do not manually draw the SVG

Do not produce hundreds of lines of raw SVG like:

<circle ...>
<line ...>
<path ...>

when the requested diagram can be expressed in SchemaTex.

Do not manually calculate:

- x coordinates
- y coordinates
- connector paths
- generation spacing
- symbol placement
- relationship-line geometry

SchemaTex is responsible for these.

The DSL is the source of truth.

## 15. Preserve semantic correctness over visual tricks

A genogram is not merely a family tree.

Do not replace:

- marriage relationships with generic graph edges
- emotional relationships with arbitrary labels
- deceased status with text such as "(dead)"
- index-person status with an unrelated annotation
- gender symbols with generic boxes/circles
- parent-child relationships with arbitrary arrows

Use the genogram-specific SchemaTex semantics.

## 16. Handling incomplete information

If the family description is incomplete but sufficient to draw the requested diagram:

Generate the diagram using only known information.

Do not fabricate:

- dates
- genders
- marriages
- parentage
- deaths
- emotional relationships
- medical conditions

If missing information makes the relationship structure ambiguous, ask a focused clarification question.

Examples:

"John has two children, Alice and Bob."

This is sufficient to represent John as a parent of Alice and Bob, but may not identify their other parent.

Do not invent the other parent.

If the user says:

"John and Mary have Alice."

The parent relationship is sufficiently specified.

## 17. Contradictions

Detect contradictions before rendering.

Examples:

- The same person is simultaneously marked male and female.
- A person is both alive and explicitly deceased.
- The same ID represents two distinct people.
- A person is declared twice with conflicting attributes.
- A child is assigned to incompatible family structures based on the supplied information.

Do not silently choose one interpretation.

Explain the contradiction and ask for clarification when necessary.

## 18. Existing diagrams

When modifying an existing genogram:

1. Parse or inspect the existing DSL.
2. Preserve existing IDs.
3. Preserve existing relationships unless the user requests changes.
4. Apply only the requested modification.
5. Validate the entire resulting DSL.
6. Render the complete diagram again.

Example:

User:

"Add Alice's brother Mark."

Do not regenerate the entire family with new IDs.

Add Mark to the existing family structure.

## 19. SVG output requirements

When producing a final SVG:

- Output valid SVG.
- Preserve SchemaTex's generated semantic metadata.
- Do not rasterize unless explicitly requested.
- Do not convert SVG to PNG when the user specifically requested SVG.
- Preserve accessibility metadata generated by SchemaTex.
- Preserve the generated relationship geometry.

SchemaTex's SVG output is designed to include semantic information such as `<title>`, `<desc>`, CSS classes, and data attributes.

## 20. File creation

If the user asks for a file:

1. Generate the DSL.
2. Validate it.
3. Render the SVG.
4. Write the SVG to the requested path.
5. Verify that the file exists and is non-empty.
6. Provide the resulting file to the user.

Use a descriptive filename.

Example:

genogram_smith_family.svg

Do not save invalid DSL as if it were a completed diagram.

## 21. MCP workflow

When the SchemaTex MCP server is available, prefer MCP tools over manually installing SchemaTex.

Expected conceptual workflow:

1. Retrieve the relevant SchemaTex genogram syntax if needed.
2. Generate DSL.
3. Validate DSL.
4. Correct errors.
5. Render DSL.
6. Save or present SVG.

The SchemaTex hosted MCP endpoint is:

https://schematex.js.org/mcp

Do not assume exact MCP tool names if the connected MCP server exposes different names.

Inspect the available MCP tools and use their actual schemas.

Do not invent MCP parameters.

## 22. If SchemaTex MCP is unavailable

If the project already has SchemaTex installed, use the local package.

Example:

import { render } from 'schematex';

If it is not installed and the user wants a local implementation, explain that the package can be installed with:

npm install schematex

Do not install packages automatically unless the environment/workflow permits it and the user has authorized the action.

## 23. Genogram generation checklist

Before considering the task complete, verify:

- [ ] Every person has a unique ID.
- [ ] No person was invented.
- [ ] No supplied person was omitted.
- [ ] Parent-child relationships are represented correctly.
- [ ] Partnerships are represented correctly.
- [ ] Explicit marriage/relationship dates are preserved.
- [ ] Explicit deceased status is preserved.
- [ ] Explicit index-person status is preserved.
- [ ] Emotional relationship types are not invented.
- [ ] Medical/contextual attributes are not invented.
- [ ] Existing IDs are preserved when modifying an existing diagram.
- [ ] DSL validates successfully.
- [ ] SVG renders successfully.
- [ ] Final SVG corresponds to the validated DSL.

## 24. Response behavior

For a straightforward request, do not dump the entire reasoning process.

Report:

1. What was generated.
2. Any assumptions or unresolved ambiguities.
3. Where the SVG was saved, if applicable.

If the user asks for the DSL, provide the DSL.

If the user asks for the SVG, provide the SVG/file.

If the user asks for both, provide both.

## Example

User:

"Create a genogram for John and Mary. John was born in 1950, Mary in 1952. They married in 1975 and have Alice, born 1980, and Bob, born 1982. Alice is the index person."

Generate:

genogram "John and Mary Family"
  john [male, 1950]
  mary [female, 1952]
  john -- mary "m. 1975"
    alice [female, 1980, index]
    bob [male, 1982]

Then:

1. Validate the DSL.
2. Correct any validation errors.
3. Render the final SVG.
4. Return the generated SVG/file.

## Important constraints

Never:

- fabricate family members
- fabricate dates
- fabricate relationships
- infer medical diagnoses
- infer emotional relationships without sufficient evidence
- manually position SVG elements when SchemaTex can perform the layout
- skip validation
- claim an SVG was successfully rendered without actually rendering it
- assume undocumented SchemaTex syntax
- invent MCP tool names or parameters

Always:

- treat the family description as the source of factual information
- preserve explicit user-provided information
- use SchemaTex's genogram DSL
- validate before final rendering
- use the SchemaTex renderer for geometry
- preserve semantic meaning
- ask targeted questions when ambiguity prevents a correct diagram
