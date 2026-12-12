# Laravel stack (use only when asked)

## Setup

```bash
composer create-project laravel/laravel <name>
cd <name>
npm install && npm run dev      # Vite handles assets
php artisan serve
```

## Structure

```
routes/web.php                     # GET / -> landing view, POST /contact
resources/views/
  layouts/app.blade.php            # head, fonts, @vite, footer
  landing.blade.php                # @include the three sections
  sections/hero.blade.php
  sections/about.blade.php
  sections/contact.blade.php
resources/css/app.css              # tokens + styles
resources/js/app.js                # scroll reveal, form enhancement
app/Http/Controllers/ContactController.php
app/Http/Requests/ContactRequest.php
```

## Conventions

- Blade components/partials per section; keep the layout in one file.
- Contact: `ContactRequest` for validation, `@csrf` in the form, flash a success message, show `@error` messages next to fields. Send with `Mail::to(...)` or log it, and tell Sai which `.env` mail settings to fill.
- Keep JS minimal (vanilla in `app.js`); don't add Livewire/Inertia unless asked.
- Cache config/routes/views for production (`php artisan optimize`) and mention it in the README.
- Same design rules apply: see `anti-template.md`.
