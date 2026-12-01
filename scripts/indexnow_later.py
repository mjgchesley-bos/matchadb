"""Started by the weekly café publish: waits for the deploy, then submits the sitemap URLs through IndexNow (see indexnow.py)."""
import os, subprocess, sys, time
time.sleep(15 * 60)
subprocess.run([sys.executable, "-X", "utf8", os.path.join(os.path.dirname(os.path.abspath(__file__)), "indexnow.py")])
