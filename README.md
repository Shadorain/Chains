# Relyk Chains

Relyk Chains is an offline dependency planner: objectives, features and tasks
laid out by typed dependencies (FS, SS, FF, SF), with milestones, external team
dependencies, releases, dates, a Grid view and a Gantt view. Plans, every saved
version and a change log live in one SQLite file on disk.

Nothing is downloaded at install or run time. The server uses only the Python 3
standard library (3.8 or newer), and the page uses system fonts and no outside
scripts.

## Run it

```sh
python3 server.py            # or ./start.sh, or double-click start.bat on Windows
```

Then open http://localhost:8080. Data goes to `data/planner.db` next to `server.py`.

Options (each also has an environment variable):

| Flag | Variable | Default | What it does |
|---|---|---|---|
| `--port` | `PLANNER_PORT` | `8080` | Port to listen on |
| `--host` | `PLANNER_HOST` | `127.0.0.1` | `0.0.0.0` lets other machines connect |
| `--data` | `PLANNER_DATA` | `./data` | Folder that holds `planner.db` |
| `--coalesce` | `PLANNER_COALESCE_SECONDS` | `120` | Autosaves from one person within this many seconds of the version's first save are grouped into one version |
| `--backups` | `PLANNER_BACKUPS` | `14` | Daily copies of `planner.db` to keep in `<data>/backups/` (`planner-YYYY-MM-DD.db`); `0` turns them off |
| `--allowed-hosts` | `PLANNER_ALLOWED_HOSTS` | *(none)* | Comma list of extra host names the server answers to, such as the name a reverse proxy serves it under. IP addresses, `localhost` and this machine's own name always work; `*` turns the host check off |

Opening `static/index.html` straight from disk also works, but then plans are
kept only in that browser and there is no version history.

## Run it in Docker

```sh
docker compose up -d --build     # http://localhost:8080
```

Data lives in the `planner-data` volume (the name is from before the rename, so
existing data carries over). On an air-gapped network:

1. On a connected machine: `docker build -t relyk-chains:1.0.0 .` then `docker save relyk-chains:1.0.0 -o relyk-chains.tar`.
2. Carry `relyk-chains.tar` across and run `docker load -i relyk-chains.tar`.
3. `docker run -d -p 127.0.0.1:8080:8080 -v planner-data:/data --name relyk-chains relyk-chains:1.0.0`

If your registry already has an approved Python image, build against it instead:
`docker build --build-arg BASE_IMAGE=<your-python-image> -t relyk-chains:1.0.0 .`

## What it keeps

- **Plans**: listed in the left sidebar. New, duplicate, archive and restore.
- **Versions**: every save. One person's autosaves within two minutes merge into
  one version; *Save version* at the top of the History panel makes a named
  one. Any version can be restored (the state before is kept too) or downloaded.
- **Change log**: one line per changed field, with who and when. Each item's
  editor has its own *Change history*.
- **Names**: set *Your name* in the account menu (the round button at the top
  right). It is sent with each save and shown in history.

## Import and export

- *Import* takes `.csv` or `.xlsx` (Jira and Smartsheet exports work), and maps
  columns to fields: name, ticket key, type, epic/feature, owner, status, dates,
  dependencies and notes. Epics become features; stories and tasks go under
  their epic. Dependencies can be ticket keys (Jira "Inward issue link (Blocks)")
  or row numbers (Smartsheet "Predecessors").
- It also takes a plan `.json` or a full backup `.json` from this app, including
  ones saved before it was renamed from Planner.
- *Settings* (gear at the foot of the sidebar) > *Download backup of every plan* saves everything to one JSON file,
  `relyk-chains-backup-YYYY-MM-DD.json`. Plan exports (*Download plan (JSON)*,
  *Download CSV*, a version from History) are named `relyk-chains-<plan name>…`.
- *Settings* (Plan settings, shared by everyone) > *Item IDs* switches features and tasks from outline
  numbers (`1.2.3`) to their ticket keys (`UDM-123`) everywhere, CSV export
  included. Items without a key keep their number.
- *Settings* > *Ticket link address* (for example
  `https://jira.example/browse/`) makes every ticket key a link to that
  address plus the key, opening in a new tab. An item's *Link override* takes
  a full URL instead. Only `http://` and `https://` links are made; leave the
  address blank and keys stay plain text.
- *Settings* > *Task box width* fixes the width of the map's
  task bars (they fill their step by default), and *Task box shows* >
  *Ticket key only* shows just each task's ticket key on them. Drag a step's
  right edge on the map to resize just that step (Shift+drag resizes them
  all); step widths are saved with the plan, so a wide step leaves room for
  dependency lines after fixed-width bars.
- The account menu's *Theme* picks System (follow your computer), Light or
  Dark. It is saved in your browser, not in the plan.

## Backups

The server copies `planner.db` to `<data>/backups/planner-YYYY-MM-DD.db` at
startup and then hourly if today's copy is missing, keeping the newest 14
(`--backups`). To make one by hand, copy `planner.db` while the server is
stopped, or use *Download backup of every plan* while it runs. In Docker:
`docker cp relyk-chains:/data/planner.db ./relyk-chains-backup.db`.

## Moving to a team server later

The data already records who made each change, and saves check for conflicts:
if someone else saved first, you choose to load their copy or keep yours (both
stay in history). To share it:

1. Run with `--host 0.0.0.0` (or change the compose port to `"8080:8080"`).
2. Put it behind your usual reverse proxy for TLS and sign-in. Relyk Chains has
   no login of its own yet; it trusts the name each person enters. Start the
   server with `--allowed-hosts <the name people type>` (for example
   `--allowed-hosts planner.corp`), or it will refuse requests that arrive
   under that name.

## Development

Start with [AGENTS.md](AGENTS.md); it's the guide for people and coding
agents alike. Then read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md),
[docs/DECISIONS.md](docs/DECISIONS.md) and [docs/BACKLOG.md](docs/BACKLOG.md).

```sh
python3 server.py --port 8090 --data .data-dev   # a dev copy that never touches data/
python3 -m unittest discover -s tests -v         # API tests, no installs
cd tests/ui && npm install && npm test           # optional UI smoke test (Node 18+)
```

## API

All JSON. Send `X-User: <name>` (URL-encoded) to attribute changes. The server
answers only to a `Host` that is an IP address, `localhost`, this machine's
name or one in `--allowed-hosts` (403 otherwise). Writes (POST, PUT, PATCH,
DELETE) must send `Content-Type: application/json` (415 otherwise), and one
whose `Origin` is `null` or matches neither its `Host` nor those names gets
403. Malformed plan data (for example `items` that isn't a list) or a
non-integer `base_rev` gets 400.

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/health` | Server check |
| GET | `/api/plans?archived=1` | List plans (archived ones with the flag) |
| POST | `/api/plans` | Create `{name, data}` or copy `{copy_from}` |
| GET | `/api/plans/{id}` | Plan with data and `rev` |
| PUT | `/api/plans/{id}` | Save `{data, base_rev}`; 409 `{rev, updated, updated_by}` if someone saved first. If only view state changed (tab, collapsed rows, timeline), it is kept without a new rev or version and the reply is `{rev, updated, unchanged: true}`, where `rev` is your `base_rev` |
| PATCH | `/api/plans/{id}` | `{name}` or `{archived: true/false}` |
| DELETE | `/api/plans/{id}` | Delete an archived plan for good |
| GET | `/api/plans/{id}/versions` | Version list |
| POST | `/api/plans/{id}/versions` | Named version `{note, base_rev}`; 409 if `base_rev` is given and stale |
| GET | `/api/plans/{id}/versions/{vid}` | One version's data |
| POST | `/api/plans/{id}/restore` | Restore `{version_id}` |
| GET | `/api/plans/{id}/changes?item=&limit=&before=` | Change log |
| GET | `/api/export` | Every plan, for backup |
