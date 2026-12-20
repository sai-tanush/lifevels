# Git flow

| Branch | Purpose | Merges into |
|---|---|---|
| `main` | Production. What runs on the VM. Protected: PR + green CI only. | n/a |
| `develop` | Integration branch. All work lands here first. | `main` via release PR |
| `feature/<epic>-<short-name>` | New work, e.g. `feature/e10-analytics` | `develop` |
| `fix/<short-name>` | Bug fixes found on develop | `develop` |
| `release/<yyyy.mm.dd>` | Optional stabilisation before deploy | `main` and back into `develop` |
| `hotfix/<short-name>` | Urgent production fix, branched from `main` | `main` and `develop` |

## Day-to-day
```bash
git switch develop && git pull
git switch -c feature/e14-settings-profile
# ...commit...
git push -u origin feature/e14-settings-profile
gh pr create --base develop --fill
```

## Releasing to the VM
```bash
gh pr create --base main --head develop --title "Release $(date +%Y.%m.%d)"
# after merge, tag it
git switch main && git pull && git tag v$(date +%Y.%m.%d) && git push --tags
# on the VM
git pull && docker compose up -d --build
```

## Commits
Conventional style: `feat:`, `fix:`, `chore:`, `docs:`, `refactor:`, `style:` (UI polish), `test:`.
CI (`.github/workflows/ci.yml`) runs lint, typecheck, tests, a fresh migrate + seed, and a production build on every PR.
