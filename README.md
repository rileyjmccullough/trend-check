# Trend Check

**An NFL and NBA betting-trend tester.** Build any betting trend (home underdogs off a
bye, road teams on a back-to-back, unders in the wind...) and see whether it's a real
edge or just luck. It uses every NFL game since 1999 from [nflverse](https://github.com/nflverse)
and every NBA game since 2012-13 from ESPN's public API.

> For research and entertainment only. Not betting advice. 21+.
> Gambling problem? Call 1-800-GAMBLER.

## What we found

**NFL** (1999–2015 discovery, 2016–now test)
- **Nearly every trend is noise.** The Trend Scanner tested 29,096 filter combinations
  (including referees, QBs, coaches, climate and field surface). 1,479 looked
  "significant" in 1999–2015, about what pure luck would produce (≈1,455), and
  **none** survived a false-discovery correction.
- Trends that "looked amazing" (55%+) did **no better than random ones afterward**
  (23% stayed profitable vs. 23% of all trends), once wind is excluded.
- Of 14 popular theories, only **unders in 15+ mph wind** passed the real-edge test
  (57%). The big caveat: wind is measured *during* the game, and bettors only have a
  forecast. Wong teasers and revenge games rated "maybe". The other 11 are noise.
- **Creative ideas (11 more):** referees don't predict totals (over-leaning refs went
  50.7%), and new QBs, first-year coaches, look-ahead spots and Denver's altitude are
  all noise. Two small-sample "maybes": **dome & warm-weather teams on the road in
  the cold** (56%, above break-even in both eras, partly a general home-in-the-cold
  effect) and **West Coast teams at night** (56%, fading).

**NBA** (2012-13 to 2018-19 discovery, 2019-20 to now test)
- **Even more clearly noise.** The scanner tested 18,540 combinations (including crew
  chiefs, national TV and overtime). 749 looked "significant", *fewer* than the ≈927
  luck alone would produce, and **none** survived.
- **13 of 14 popular theories are noise.** Fading road teams on a back-to-back hits
  49.8%: tired teams do lose more (44.6%), but the line already gives them about
  2.3 extra points. The lone "maybe" (fading a team's first home game after a 4+ game
  road trip, 52.4%) sits right at break-even.
- The one pattern that kept showing up: **betting against a team that won its last
  game by 1–5** went 52.5% before and 52.6% after. That's consistent, but barely above
  the 52.4% break-even, and it was found by searching, so it's a "maybe" at best.
- **Creative ideas (10 more):** crew chiefs don't predict totals or sides, and fading
  national-TV favorites is a coin flip (49.7% cover). The most interesting lead in the
  whole project: **fading teams that won their last game in overtime** went 55.3% then
  54.9% (~1,000 games), while overtime *losers* show nothing. It was found while
  digging, so it's capped at "maybe" and worth watching on new games.
- **Rule used throughout:** referee tendencies use only *earlier* seasons, and any idea
  found by slicing the data after looking can never be rated higher than "maybe".

**No free player-prop data exists.** Historical prop lines are only sold by paid
services, and only back to about 2023, so props aren't included.

Full reports (created when you run the pipeline): `data/theories_report.md`,
`data/scanner_report.md`, `data/deep_dives.md`, and the same three in `data/nba/`.

## How it works

```
pipeline/            Python: download data, build features, run the analysis
  build_data.py        NFL: downloads games, makes one row per team per game
  verify_data.py       NFL: checks the spread sign (famous games, base rates)
  test_theories.py     NFL: the 14 popular theories
  trend_scanner.py     tests every combo of up to 3 filters, honestly (both sports)
  deep_dives.py        NFL: digs into results that look too good
  creative.py          shared helpers: referee tendencies (earlier seasons only), win %
  nba/fetch_espn.py    NBA: downloads games + lines from ESPN (only new days)
  nba/fetch_details.py NBA: referees, national TV, overtime per game (only new games)
  nba/build_nba.py     NBA: features (back-to-backs, road trips, altitude...)
  nba/verify_nba.py    NBA: line checks + cross-check vs an independent archive
  nba/analyze_nba.py   NBA: 14 popular theories + the scanner
  nba/deep_dives_nba.py NBA: digging into suspicious results
  run_all.py           runs everything in order (or `run_all.py nfl` / `nba`)
data/                NFL output;  data/nba/  NBA output
site/                the website: Vite + React + TypeScript + Tailwind + Recharts
.github/workflows/refresh-and-deploy.yml   automatic refresh + deploy
```

Key ideas:
- **Discovery vs test:** trends are judged on older seasons, then checked on newer
  ones they never saw. A real edge should keep working.
- **Break-even is 52.4%,** not 50%, because of the -110 vig.
- **Games where both teams fit a trend are skipped,** because betting both sides always
  goes 1-1.
- **NBA lines are a consensus:** the middle value across all the sportsbooks ESPN lists
  for each game. Since 2024-25 ESPN shows only one book (DraftKings).
- Everything on the site runs in your browser. There's no server or database.

## Run it on your computer

You need **Python 3.12+** and **Node.js** (LTS). On Windows you can install Node with
`winget install OpenJS.NodeJS.LTS`.

```bash
# 1. Install the Python packages (one time)
python -m pip install -r requirements.txt

# 2. Download the data and run the analysis
#    (the first NBA download takes ~30 minutes; after that, a few seconds)
python pipeline/run_all.py

# 3. Start the website
cd site
npm install        # one time
npm run dev        # then open http://localhost:5173
```

**Windows tip:** if PowerShell says running scripts is disabled, type `npm.cmd`
instead of `npm` (for example `npm.cmd run dev`). If it says `npm` isn't recognized,
close and reopen the terminal after installing Node.

## Put it online for free (GitHub Pages)

The site is hosted for free on GitHub Pages. A GitHub Action refreshes the data and
republishes the site automatically.

1. **Make a free GitHub account** at <https://github.com/signup>.
2. **Install GitHub Desktop** from <https://desktop.github.com> and sign in with
   that account. GitHub Desktop is a point-and-click app, so you don't need to learn Git commands.
3. **Add this folder:** in GitHub Desktop, choose *File → Add local repository*, pick
   the `trend-check` folder, and click **"create a repository"** when it offers. Keep
   the name `trend-check`. Then click **Create repository**.
4. **Make the first commit:** type a summary like `First version` in the bottom-left
   box and click **Commit to main**. (This includes `data/nba/nba_games_raw.csv`, the
   NBA game archive, so the Action doesn't have to download 14 seasons again.)
5. **Publish:** click **Publish repository** at the top. **Uncheck** "Keep this code
   private" (free GitHub Pages needs a public repo), then click **Publish repository**.
6. **Turn on Pages:** on github.com, open your repo, go to **Settings → Pages**, and
   under **Build and deployment → Source** choose **GitHub Actions**.
7. **Run it the first time:** go to the repo's **Actions** tab, click
   **Refresh data and deploy**, then **Run workflow**. Wait about 5 minutes for both
   jobs to show a green check mark.
8. **Visit your site** at `https://YOUR-USERNAME.github.io/trend-check/`
   (NBA: `.../trend-check/#/nba`). The link also appears on the finished workflow run.

From then on:
- **Twice a day, September through June**, the Action downloads the newest NFL and NBA
  games and lines, re-runs all the checks and analysis, saves the NBA archive back to
  the repo, and republishes the site. (In GitHub Desktop, click **Fetch origin** before
  you make your own changes, to pick up those automatic updates.)
- **Every time you commit and push** a change in GitHub Desktop, the site rebuilds.
- **If the data checks ever fail** (for example, a data source changes), the Action
  stops and the site keeps its last good version. GitHub emails you.
- **Off-season note:** GitHub pauses scheduled Actions in repos with no activity for
  60 days. If that happens, it emails you. Open the Actions tab and click
  **Enable workflow** before the season starts.

## Data caveats

**NFL**
- Spreads and totals are nflverse closing lines. They're close to market closing
  numbers, but sometimes half a point off, especially in older seasons.
- Fixes applied: 102 night games from 2000–2005 listed at 9:00 a.m. were changed to
  9:00 p.m. 1999 has no kickoff times, so non-Monday 1999 games have no kickoff slot.
  The 2001 week-off after 9/11 is not counted as a bye.
- Weather is recorded at game time and is missing for domes and some recent games.

**NBA**
- ESPN lines are pregame lines from many sportsbooks (one book since 2024-25). Checked
  against an independent archive: ESPN's lines predicted results slightly *better*
  (average miss 9.83 vs 9.91 points on the margin, 14.06 vs 14.58 on the total), which
  is what you'd expect from lines closer to closing.
- 80 postponed or canceled games (COVID, the 2020 bubble boycott, weather, the 2025 LA
  fires) are dropped; their rescheduled games are kept.
- NBA totals rose ~35 points since 2013, so a fixed "total" filter mostly picks out
  certain seasons.
- Referees, national TV and overtime come from ESPN's game summaries (crew chief = the
  first official listed). "Games left in the season" is only known for finished seasons.

**Both:** "This Week" / "Today" use lines from the last refresh, not live odds.

**Pre-game data for upcoming games:** NFL weather systems use a free Open-Meteo
forecast (temperature and wind at kickoff) for outdoor stadiums, labeled as a forecast
on the site. NBA referee crews and national TV come from ESPN on game day (crews are
usually posted that morning). NFL referee crews aren't published anywhere free before
kickoff, so NFL referee systems can't match upcoming games.
