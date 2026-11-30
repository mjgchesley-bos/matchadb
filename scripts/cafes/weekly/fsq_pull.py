import duckdb, sys, time
sys.stdout.reconfigure(encoding="utf-8")
t = open("C:/temp/cafes/hf_token.txt").read().strip()
con = duckdb.connect()
con.execute("INSTALL httpfs; LOAD httpfs;")
con.execute(f"CREATE SECRET hf (TYPE HUGGINGFACE, TOKEN '{t}')")
rel = sys.argv[1] if len(sys.argv) > 1 else "2026-10-15"   # the release passed in by weekly_refresh.py (this was hard-coded to 2026-10-15 until 2026-11-29)
src = f"hf://datasets/foursquare/fsq-os-places/release/dt={rel}/places/parquet/*.parquet"
t0 = time.time()
SQL = f"""
COPY (
  SELECT fsq_place_id, name, latitude, longitude, address, locality, region, postcode, country,
         tel, website, instagram, fsq_category_labels, date_created, date_refreshed
  FROM read_parquet('{src}')
  WHERE date_closed IS NULL
    AND (name ILIKE '%matcha%' OR name ILIKE '%maccha%' OR name LIKE '%抹茶%' OR name LIKE '%말차%' OR name LIKE '%マッチャ%' OR name LIKE '%茶寮%')
) TO 'C:/temp/cafes/fsq_matcha_names.parquet' (FORMAT PARQUET)
"""
for attempt in range(1, 5):   # Hugging Face rate limit (HTTP 429): wait politely and try again, never hammer
    try:
        con.execute(SQL)
        break
    except Exception as e:
        if "429" not in str(e) or attempt == 4:
            raise
        print("rate limited (429); waiting 3 minutes, attempt", attempt, flush=True)
        time.sleep(180)
print("done", round(time.time() - t0), "s")
n = con.execute("select count(*) from 'C:/temp/cafes/fsq_matcha_names.parquet'").fetchone()
print(n)
