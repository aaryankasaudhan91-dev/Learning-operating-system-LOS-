# Contributing to Synapse (LOS)

Thanks for helping! New contributors are welcome, including people making their first open source contribution.

## Pick a task

Start with an open [good first issue](https://github.com/aaryankasaudhan91-dev/Learning-operating-system-LOS-/labels/good%20first%20issue). Comment on it before you begin, so two people don't do the same work. For anything not listed, open an issue first and describe the change.

## Set up

Fork the repository, clone your fork and make a branch:

```bash
git clone https://github.com/<your-username>/Learning-operating-system-LOS-.git
cd Learning-operating-system-LOS-
git switch -c fix/short-description
```

You need Node.js 22.

```bash
npm install
npm run setup:env
npm run dev
```

The app runs at http://localhost:5173 and the API at http://localhost:3000. Signing in needs MongoDB and Firebase settings, described in [ENVIRONMENT_SETUP.md](ENVIRONMENT_SETUP.md).

## Check your change

```bash
npm run typecheck
npm run test:backend
```

The same checks run on every pull request.

## Open a pull request

- Send it to the `Version-2` branch and write `Fixes #<issue number>` in the description.
- Say what changed and which checks you ran.
- Add before and after screenshots if the change is visible.
- Keep it to one issue. Small pull requests are easier to review.
- Never commit passwords, API keys or `.env` files.

Stuck? Ask on the issue. Contributions are released under the project's [license](LICENSE).
