# Café data: weekly refresh

`weekly_refresh.py` keeps the café map (`/cafes`) current. It is built to run unattended once a week and **never publishes
unless every check passes**. Working files (place data, crawl results, the Hugging Face token) live in `C:\temp\cafes`,
outside git; everything needed to rebuild them is in this folder.

## What a run does

1. **Sources (monthly, when a newer release exists).** Overture Maps places (`export.py`, `export_intl.py`, `export2.py`)
   Australia has its own one-file pull (`export_au.py`: Overture core + extra categories, and every café-type Foursquare venue; run with `overture`, `fsq` or `both`). Foursquare OS Places (`fsq_pull_all.py` every café-type venue, `fsq_pull.py` places with matcha in the name, then
   `fsq_all_to_cands.py` / `fsq_to_cands.py`). Release versions are remembered in `overture_release.txt` / `fsq_release.txt`.
2. **Crawl.** `crawl2.cjs` reads each café's own website (homepage, menu/drinks pages, sitemap, PDF menus) and records whether it
   mentions matcha. Each week it re-reads: sites never checked, every site currently listed, sites that failed once (a site that fails
   to load twice in a row is dropped from the crawl for good, since 2026-11-30; a 429 does not count), and one sixth of the "checked, no matcha" sites (so everything is re-read about every 6 weeks). Honest
   user agent, robots.txt honoured, certificate checks left on.
3. **Build.** `build_all2.py` merges the place sources with the crawl results. Rules worth knowing:
   - Chains are not listed: a website used by 25+ distinct outlets is a chain.
   - A listing needs matcha on the café's own site (or in its own name).
   - Weekly crawl results replace older ones, but a crawl that finds no matcha NEVER removes a listing (since 2026-11-19: plain
     reads miss script-built and image menus). Misses are only counted; removal needs positive proof (closed, not a venue, duplicate,
     shop only) recorded by a person's review. A failed fetch never removes anything either.
   - Two records for the same café (same website, same spot, similar name) become one.
   - A website that belongs to a group of same-named cafés is not credited to differently named places elsewhere.
4. **Verify.** No region may shrink by more than 3%, JSON must parse, ids must be unique, coordinates valid, and the cafés in
   `gold_cafes.json` must still be listed. Add well-known matcha cafés there whenever you learn of one.
5. **Publish.** Copy to `data/cafes` and `public/data`, `npm run build`, commit, push (Amplify deploys).
6. **Report.** `C:\temp\cafes\weekly_report.json`.

```
python -I weekly_refresh.py                 # full weekly run
python -I weekly_refresh.py --no-crawl      # rebuild and publish from the crawl results already on disk
python -I weekly_refresh.py --no-publish    # do everything except publish
python -I weekly_refresh.py --resume 20261129   # finish an interrupted crawl (keeps its results), then build and publish
```

## Honest limits

Cafés with no website of their own (about a third of all cafés) cannot be checked by this method. Sites that block
automated readers, show the menu only as an image, or use a login-only ordering app are also missed. New cafés appear when
Overture / Foursquare add them (monthly releases). The weekly web spot-check (a person or Claude searching "best matcha in
&lt;city&gt;" and comparing with the map) finds what these sources miss; add anything it finds to `gold_cafes.json`.

## Japan: menus and hours from the café's own site

`jp_hours.py` (opening hours) and `jp_menus.py` (item names and prices) read the text a visitor can see on a Japanese café's own
website and keep it as written. They are not part of the weekly run: run one at a time, in the foreground, when no other crawl is
running. Both resume from their log in `C:/temp/jp` and skip sites read in the last 60 days.

```
python -X utf8 jp_menus.py --workers 24      # about 25 minutes for ~6,600 sites; stop and start again at will
python -X utf8 jp_menus.py --finish          # rewrite data/jp-menus.json from the log after a rule change (no fetching)
python -X utf8 jp_menus.py --url https://...  # what would be kept from one page
python -X utf8 jp_hours_branches.py --workers 24   # hours for shops on a shared website, matched by phone (about 7 minutes)
python -X utf8 jp_hours.py --finish               # rewrite data/jp-hours.json from both hours logs
```

What is shown and what is not is decided in `finish()` (trust check, same-brand check for shared websites); the rules are listed at
the top of the script. After any change, read a random sample of the result before publishing.

## Europe: menus and opening hours (2026-12-04)

`eu_pages.py` reads each European café's own website (own site only, visible text only) for menu items with prices and for the
week's opening hours, as written. Runs in the weekly refresh; a site is re-read after 60 days. Log: `C:/temp/eu/pages.jsonl`.

    python eu_pages.py                      # crawl what is due, then write data/eu-menus.json and data/eu-hours.json
    python eu_pages.py --finish             # re-score the log, no fetching
    python eu_pages.py --url https://... --cc DE

`src/lib/eu-pages.ts` LOCAL_LANG lists the countries whose German / French / Spanish pages are in the sitemaps.

- `asia_pages.py` (2026-12-05): Asia and Oceania menus and hours -> `data/ap-menus.json`, `data/ap-hours.json`. Built on `eu_pages.py` (same rules) with this region's currencies, day names and menu words; shop pages are left out. Test one page with `--url ... --cc AU`.
