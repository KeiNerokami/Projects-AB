# ASP.NET Core stack (use only when asked)

## Setup

```bash
dotnet new webapp -n <Name>       # Razor Pages
cd <Name>
dotnet run
```

## Structure

```
Pages/
  Index.cshtml                    # composes the sections
  Index.cshtml.cs
  Shared/_Layout.cshtml           # head, fonts, footer
  Shared/_Hero.cshtml             # partial views
  Shared/_About.cshtml
  Shared/_Contact.cshtml
wwwroot/
  css/site.css                    # tokens + styles
  js/site.js                      # scroll reveal, form enhancement
Program.cs
```

## Conventions

- Razor Pages with partial views per section.
- Contact: a `[BindProperty]` model with data annotations (`[Required]`, `[EmailAddress]`, `[StringLength]`), `OnPostAsync` checks `ModelState.IsValid`, anti-forgery is on by default, show validation messages with tag helpers.
- Keep secrets in user-secrets / environment config, never in source.
- Replace the default Bootstrap look with custom CSS; the stock template is exactly the generic style this skill avoids.
- Enable response compression and static file caching in `Program.cs` for speed.
- Same design rules apply: see `anti-template.md`.
