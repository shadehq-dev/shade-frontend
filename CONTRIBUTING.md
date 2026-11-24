Thanks for helping. SHADE's frontend kit gets better when changes come back
instead of living in separate forks.

Not sure where to start? Look for issues labelled
"good first issue", or open an issue to ask.

# Contributing to the frontend kit

## Issues and bug reports

Please open an issue for a bug or an idea for a feature. A question about how something works goes to GitHub
Discussions on this repository instead. Choose the template
that fits (**Bug report** or **Feature request**) and fill it in as far as you can. For a bug, the steps to reproduce
it, the framework you use and the versions (the kit's, SHADE's) help most.

Before opening one, please search the existing issues, and the
[known issues](https://github.com/shadehq-dev/shade-docs/blob/main/content/7.project/2.known-issues.md) in the
documentation.

## Pull requests

Pull requests are welcome. For a larger change, open an issue first, so we can agree on the approach before you put
time into it. A change to SHADE itself (the API, the admin, core, the plugin SDK) belongs in
[`shadehq-dev/shade`](https://github.com/shadehq-dev/shade); one that needs both lands as a pull request in each.

### Sign off your commits

Every commit in a pull request carries a sign-off under the [Developer Certificate of Origin](https://developercertificate.org/)
(DCO). With it you state that you wrote the change, or otherwise have the right to submit it under the kit's licence
(Apache-2.0). There is no contributor agreement to sign.

Sign off with `-s`:

```sh
git commit -s -m "Keep the heading order in a deferred island"
```

Git adds a line with the name and email of your Git configuration:

```
Signed-off-by: Your Name <you@example.com>
```

Use your real name. Forgot it on earlier commits? `git rebase --signoff main` adds it to every commit of your branch.

### Run the checks

Until `@shadestack/core` is on npm, the kit is checked inside the SHADE workspace, where it is the `frontend/` folder
(see the [README](README.md#developing)). Run these in `frontend/` before you open the pull request:

```sh
pnpm lint           # style and the type-aware rules (nothing `any` used unchecked, no promise left floating)
pnpm typecheck
pnpm test:affected  # the packages changed since origin/main and those that depend on them; pnpm test runs all
pnpm test:e2e       # the renderer's browser tests, when the renderer, an adapter or e2e/ changed
pnpm test:starters  # when a starter changed
```

### How a change is put together

- One pull request does one thing, with its tests.
- The working rules are in [AGENTS.md](AGENTS.md) and [engineering-principles.md](engineering-principles.md): read them
  before a larger change. SHADE's decision records
  ([`docs/decisions/` in `shade`](https://github.com/shadehq-dev/shade/tree/main/docs/decisions)) say why the kit is
  built the way it is.
- A change to what the kit gives goes in `CHANGELOG.md`; an adapter's in its own `CHANGELOG.md`.
- A change to what users can do, or to what a frontend gets, comes with a pull request in
  [`shade-docs`](https://github.com/shadehq-dev/shade-docs) that updates its page. The two link each other.
- No new dependency without asking in the issue first.

## Security issues

Never report a vulnerability in a public issue. Follow [SECURITY.md](SECURITY.md) to report it privately.

## Documentation

The documentation is in [`shadehq-dev/shade-docs`](https://github.com/shadehq-dev/shade-docs). Issues and pull requests
about the docs are welcome there.
