# Flask stack (last choice, only when the task explicitly asks for Flask)

## Setup

```bash
python -m venv .venv && source .venv/bin/activate
pip install flask
flask --app app run --debug
```

## Structure

```
app.py
templates/
  base.html
  index.html            # includes the three sections
  sections/hero.html
  sections/about.html
  sections/contact.html
static/
  css/style.css         # tokens + styles
  js/main.js            # scroll reveal, form enhancement
requirements.txt
```

## Conventions

- Jinja template inheritance: `base.html` holds head/fonts/footer; sections are `{% include %}` partials.
- Routes: `GET /` renders the page, `POST /contact` validates and responds (redirect with `flash()`, or JSON if the form uses `fetch`).
- Validate server-side (required fields, email format, length limits). For CSRF use `Flask-WTF` if a session-based form is needed.
- Load secrets (mail credentials, `SECRET_KEY`) from environment variables, never hardcode.
- For production, tell Sai to run behind Gunicorn (`gunicorn app:app`), not the dev server.
- Same design rules apply: see `anti-template.md`.
